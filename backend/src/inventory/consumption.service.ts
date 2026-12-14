import { Injectable } from '@nestjs/common';
import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { lockBranch, postMovement, type Tx } from './inventory.repository';
import { StockService } from './stock.service';
import { Q4, fmtQ } from './units';

export const CONSUMPTION_TRIGGER = 'PREPARING';
/**
 * Stock is consumed exactly when an order enters PREPARING, in the same transaction as the status write.
 * PENDING/CONFIRMED do not touch stock; cancellation before PREPARING restores nothing because nothing moved.
 * Each order item has one OrderConsumption row (unique orderItemId), so retries and concurrent transitions cannot double-consume.
 */
@Injectable()
export class ConsumptionService {
  constructor(private readonly stock: StockService) {}
  async consume(tx: Tx, cafeId: string, orderId: string, userId: string): Promise<void> {
    const order = await tx.$queryRaw<{ id: string; cafeId: string; branchId: string | null; status: string }[]>`
      SELECT id, "cafeId", "branchId", status FROM "Order" WHERE id=${orderId} AND "cafeId"=${cafeId} FOR UPDATE`;
    if (!order.length) throw new NotFoundException('ORDER_NOT_FOUND');
    if (order[0].status !== 'PREPARING') return;
    const branchId = await this.resolveBranch(tx, cafeId, order[0].branchId);
    if (!branchId) return;
    await lockBranch(tx, cafeId, branchId);
    const items = await tx.orderItem.findMany({ where: { orderId }, include: { consumption: true } });
    for (const item of items) {
      if (item.consumption) continue;
      const variantKey = item.variantId ?? '';
      const recipe = await tx.recipe.findFirst({
        where: { cafeId, productId: item.productId, variantKey, active: true },
        orderBy: { version: 'desc' },
        include: { lines: { include: { ingredient: { select: { name: true, baseUnit: true } } }, orderBy: { ingredientId: 'asc' } } },
      });
      if (!recipe) {
        await tx.orderConsumption.create({ data: { cafeId, orderId, orderItemId: item.id, productId: item.productId, productNameSnapshot: item.productNameSnapshot, branchId, warning: 'NO_RECIPE' } });
        continue;
      }
      if (recipe.lines.length === 0) {
        await tx.orderConsumption.create({ data: { cafeId, orderId, orderItemId: item.id, productId: item.productId, productNameSnapshot: item.productNameSnapshot, recipeId: recipe.id, recipeVersion: recipe.version, branchId, warning: 'EMPTY_RECIPE' } });
        continue;
      }
      const consumption = await tx.orderConsumption.create({ data: { cafeId, orderId, orderItemId: item.id, productId: item.productId, productNameSnapshot: item.productNameSnapshot, recipeId: recipe.id, recipeVersion: recipe.version, branchId } });
      for (const line of recipe.lines) {
        const perUnit = new Decimal(line.quantity.toString());
        const total = Q4(perUnit.mul(item.quantity));
        const bal = await tx.stockBalance.findUnique({ where: { cafeId_branchId_ingredientId: { cafeId, branchId, ingredientId: line.ingredientId } } });
        const cost = new Decimal(String(bal?.avgCost ?? 0));
        const batches = await this.stock.deductBatches(tx, cafeId, branchId, line.ingredientId, total);
        const { movement } = await postMovement(tx, {
          cafeId, branchId, ingredientId: line.ingredientId, type: 'SALE_CONSUMPTION', baseQuantity: total.neg(), unitCost: new Decimal(cost.toString()),
          referenceType: 'ORDER_ITEM', referenceId: item.id, idempotencyKey: `sale:${item.id}:${line.ingredientId}`,
          userId, note: `order ${orderId} · recipe v${recipe.version}`, role: 'SYSTEM',
        });
        await tx.ingredientConsumption.create({
          data: { cafeId, consumptionId: consumption.id, ingredientId: line.ingredientId, ingredientName: line.ingredient.name, unit: line.ingredient.baseUnit, quantity: fmtQ(total), unitCost: cost.toString(), totalCost: Q4(total.mul(cost.toString())).toDecimalPlaces(4).toString(), movementId: movement.id, batchAllocations: batches as unknown as Prisma.InputJsonValue },
        });
      }
    }
  }
  private async resolveBranch(tx: Tx, cafeId: string, explicit: string | null) {
    if (explicit) return explicit;
    const branch = await tx.branch.findFirst({ where: { cafeId, isActive: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true } });
    return branch?.id ?? null;
  }
}
