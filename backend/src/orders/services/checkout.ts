import { createHash } from 'node:crypto';

import type { Checkout, CartLine } from '@cafe/contracts';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { details, lockCafe, selling } from '../../catalog/catalog.repository';
import { assertBranch } from '../../inventory/inventory.repository';
import type { OrderRepository } from '../repositories/order.repository';

type ItemProduct = Prisma.ProductGetPayload<{ include: typeof details }>;
export function priceLine(product: ItemProduct, line: CartLine, currency: string) {
  if (!product || product.currency !== currency) throw new BadRequestException();
  const variant = product.variants.find((v) => v.id === line.variantId && v.isAvailable);
  if (!variant && (product.variants.length || line.variantId)) throw new BadRequestException();
  let unit = new Decimal((variant?.price ?? product.basePrice).toString());
  const modifiersSnapshot = product.links.flatMap(({ group }) => {
    if (!group.isAvailable) return [];
    const selected = group.options.filter((o) => o.isAvailable && line.optionIds.includes(o.id));
    if (group.currency !== currency || selected.length < group.min || selected.length > group.max)
      throw new BadRequestException();
    return selected.map((o) => {
      unit = unit.add(o.price.toString());
      return { id: o.id, name: o.name, group: group.name, price: o.price.toString() };
    });
  });
  if (modifiersSnapshot.length !== line.optionIds.length) throw new BadRequestException();
  if (!unit.eq(line.expectedPrice)) throw new ConflictException();
  return {
    productId: product.id,
    productNameSnapshot: product.name,
    productImageSnapshot: product.imageUrl,
    quantity: line.quantity,
    note: line.note,
    unitPriceSnapshot: unit.toFixed(2),
    subtotal: unit.mul(line.quantity).toFixed(2),
    modifiersSnapshot,
    ...(variant && { variantSnapshot: { name: variant.name, price: variant.price.toString() }, variantId: variant.id }),
  };
}
export async function placeOrder(repo: OrderRepository, cafeId: string, userId: string, input: Checkout) {
  const { requestId, channel, tableId, currency, customerNote, paymentMethod } = input;
  if ((channel === 'DINE_IN') !== !!tableId) throw new BadRequestException();
  const requestHash = createHash('sha256')
    .update(JSON.stringify({ ...input, customerNote: customerNote.trim() }))
    .digest('hex');
  const prior = async (db: Prisma.TransactionClient) => {
    const order = await db.order.findFirst({
      where: { cafeId, userId, requestId, deletedAt: null },
      include: repo.orderInclude,
    });
    if (order && order.requestHash !== requestHash) throw new ConflictException();
    return order;
  };
  try {
    return await repo.prisma.$transaction(async (tx) => {
      await lockCafe(tx, cafeId);
      const existing = await prior(tx);
      if (existing) return { order: existing, created: false };
      const table = tableId
        ? await tx.cafeTable.findFirst({ where: { cafeId, id: tableId, isActive: true } })
        : null;
      if (tableId && !table) throw new BadRequestException();
      if (input.branchId) {
        const branch = await assertBranch(tx, cafeId, input.branchId);
        if (branch.currency !== currency) throw new BadRequestException('BRANCH_CURRENCY');
      }
      const products = await tx.product.findMany({
        where: { cafeId, id: { in: input.items.map((i) => i.productId) }, ...selling },
        include: details,
      });
      const items = input.items.map((line) =>
        priceLine(
          products.find((p) => p.id === line.productId),
          line,
          currency,
        ),
      );
      const total = items.reduce((sum, i) => sum.add(i.subtotal), new Decimal(0));
      if (total.gt('99999999.99')) throw new BadRequestException();

      // Optional CRM attribution: the customer must exist in this cafe and be active.
      let customerId: string | null = null;
      if (input.customerId) {
        const customer = await tx.customer.findFirst({
          where: { id: input.customerId, cafeId, status: 'ACTIVE' },
          select: { id: true },
        });
        if (!customer) throw new NotFoundException('CUSTOMER_NOT_FOUND');
        customerId = customer.id;
      }

      const order = await tx.order.create({
        data: {
          cafeId,
          userId,
          channel,
          tableId,
          tableName: table?.name,
          branchId: input.branchId ?? null,
          requestId,
          requestHash,
          customerNote: customerNote.trim(),
          customerId,
          paymentMethod,
          currency,
          subtotal: total.toFixed(2),
          total: total.toFixed(2),
          estimatedPreparationTime: Math.max(...products.map((p) => p.preparationTime)),
          items: { create: items },
        },
        include: repo.orderInclude,
      });
      return { order, created: true };
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const order = await prior(repo.prisma);
      if (order) return { order, created: false };
      throw new ConflictException();
    }
    throw e;
  }
}
