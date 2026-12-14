import { createHash } from 'node:crypto';

import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import type { ActionDto, POUpdateDto, PurchaseOrderDto, ReceiveDto } from './inventory.dto';
import type { Access } from './inventory.policy';
import { PAGE, idempotent, lockBranch, lockIngredient, meta, nextNumber, postMovement, type Tx } from './inventory.repository';
import { InventoryService } from './inventory.service';
import { StockService } from './stock.service';
import { Q4, convert, fmtQ } from './units';

type Query = Record<string, string | number | undefined>;
const poInclude = {
  supplier: { select: { name: true, code: true } },
  branch: { select: { name: true, code: true } },
  lines: { include: { ingredient: { select: { name: true, code: true, baseUnit: true } } }, orderBy: { id: 'asc' as const } },
  receipts: { orderBy: { receivedAt: 'desc' as const }, include: { lines: { include: { ingredient: { select: { name: true, baseUnit: true } } } } } },
} satisfies Prisma.PurchaseOrderInclude;
const transferInclude = {
  fromBranch: { select: { name: true, code: true, currency: true } },
  toBranch: { select: { name: true, code: true } },
  lines: { include: { ingredient: { select: { name: true, code: true, baseUnit: true } } }, orderBy: { id: 'asc' as const } },
  receipts: { orderBy: { createdAt: 'desc' as const }, include: { lines: { include: { ingredient: { select: { name: true, baseUnit: true } } } } } },
} satisfies Prisma.StockTransferInclude;
function prepareLines<T extends { ingredientId: string; quantity: string; unit: 'G' | 'KG' | 'ML' | 'L' | 'PIECE' | 'PACKAGE' | 'BOTTLE' | 'BAG' }>(
  lines: T[], ingredients: { id: string; baseUnit: T['unit'] }[], label: string,
) {
  const ids = lines.map((l) => l.ingredientId);
  if (new Set(ids).size !== ids.length) throw new BadRequestException('DUPLICATE_INGREDIENT');
  if (ingredients.length !== ids.length) throw new BadRequestException(label === 'PO' ? 'INGREDIENT_INVALID' : 'INGREDIENT_INVALID');
  return lines.map((l) => {
    const ing = ingredients.find((i) => i.id === l.ingredientId)!;
    const qty = Q4(l.quantity);
    if (!qty.gt(0)) throw new BadRequestException('QUANTITY_INVALID');
    return { ...l, quantity: fmtQ(qty), baseQuantity: fmtQ(convert(qty, l.unit, ing.baseUnit)) };
  });
}
@Injectable()
export class ProcurementService {
  constructor(private readonly base: InventoryService, private readonly stock: StockService) {}
  private tx<T>(fn: (tx: Tx) => Promise<T>) { return this.base.tx(fn); }
  async poList(access: Access, q: Query) {
    const page = Number(q.page ?? PAGE.page), limit = Number(q.limit ?? PAGE.limit);
    if (q.branchId) await this.base.branch(access, String(q.branchId));
    const ids = q.branchId ? [String(q.branchId)] : (await this.base.allowedBranches(this.base.repo.db as unknown as Tx, access)).map((b) => b.id);
    const where: Prisma.PurchaseOrderWhereInput = { cafeId: access.cafeId, branchId: { in: ids }, ...(q.filter && q.filter !== 'all' && { status: q.filter as Prisma.PurchaseOrderWhereInput['status'] }), ...(q.ingredientId && { lines: { some: { ingredientId: String(q.ingredientId) } } }) };
    const [data, total] = await Promise.all([
      this.base.repo.db.purchaseOrder.findMany({ where, include: { supplier: { select: { name: true } }, branch: { select: { name: true } }, _count: { select: { lines: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit }),
      this.base.repo.db.purchaseOrder.count({ where }),
    ]);
    return { data, meta: meta(page, limit, total) };
  }
  async po(access: Access, id: string) {
    const po = await this.base.repo.db.purchaseOrder.findFirst({ where: { id, cafeId: access.cafeId }, include: poInclude });
    if (!po) throw new NotFoundException();
    return po;
  }
  private async validatePO(tx: Tx, access: Access, dto: PurchaseOrderDto) {
    const supplier = await tx.supplier.findFirst({ where: { id: dto.supplierId, cafeId: access.cafeId, archivedAt: null, isActive: true } });
    if (!supplier) throw new BadRequestException('SUPPLIER_INVALID');
    await this.base.branch(access, dto.branchId, tx);
    const ids = [...new Set(dto.lines.map((l) => l.ingredientId))];
    const ingredients = await tx.ingredient.findMany({ where: { cafeId: access.cafeId, id: { in: ids }, archivedAt: null, isActive: true } });
    if (ingredients.length !== ids.length) throw new BadRequestException('INGREDIENT_INVALID');
    return dto.lines.map((l) => {
      const ing = ingredients.find((i) => i.id === l.ingredientId)!;
      const qty = Q4(l.quantity);
      if (!qty.gt(0)) throw new BadRequestException('QUANTITY_INVALID');
      const base = convert(qty, l.unit, ing.baseUnit);
      const cost = Q4(l.expectedUnitCost);
      const baseCost = cost.mul(convert(1, l.unit as typeof ing.baseUnit, ing.baseUnit));
      return { ingredientId: l.ingredientId, quantity: fmtQ(qty), unit: l.unit, baseQuantity: fmtQ(base), expectedUnitCost: fmtQ(cost), expectedBaseCost: fmtQ(baseCost), note: l.note ?? '' };
    });
  }
  async createPO(access: Access, dto: POUpdateDto) {
    const result = await this.tx(async (tx) => {
      return idempotent(tx, access.cafeId, dto, 'po', async () => {
        const lines = await this.validatePO(tx, access, dto);
        const number = await nextNumber(tx, access.cafeId, 'PO', 'PO');
        const po = await tx.purchaseOrder.create({
          data: { cafeId: access.cafeId, branchId: dto.branchId, supplierId: dto.supplierId, currency: dto.currency, expectedDate: dto.expectedDate ? new Date(dto.expectedDate + 'T12:00:00Z') : null, notes: dto.notes, number, createdBy: access.userId, lines: { create: lines } },
        });
        return po.id;
      });
    });
    return this.po(access, result.id);
  }
  async updatePO(access: Access, id: string, dto: POUpdateDto) {
    return this.tx(async (tx) => {
      const hash = JSON.stringify(dto);
      const existing = await tx.inventoryOperation.findUnique({ where: { cafeId_requestId: { cafeId: access.cafeId, requestId: dto.requestId } } });
      if (existing) {
        if (existing.requestHash !== hash || existing.operation !== 'po.update') throw new ConflictException('REQUEST_REUSED');
        return existing.resultId;
      }
      const po = await tx.purchaseOrder.findFirst({ where: { id, cafeId: access.cafeId } });
      if (!po) throw new NotFoundException();
      if (po.status !== 'DRAFT') throw new ConflictException('PO_NOT_DRAFT');
      const lines = await this.validatePO(tx, access, dto);
      await tx.purchaseOrderLine.deleteMany({ where: { purchaseOrderId: id, cafeId: access.cafeId } });
      await tx.purchaseOrder.update({ where: { id, cafeId: access.cafeId }, data: { branchId: dto.branchId, supplierId: dto.supplierId, currency: dto.currency, expectedDate: dto.expectedDate ? new Date(dto.expectedDate + 'T12:00:00Z') : null, notes: dto.notes, lines: { create: lines } } });
      await tx.inventoryOperation.create({ data: { cafeId: access.cafeId, requestId: dto.requestId, operation: 'po.update', requestHash: hash, resultId: id } });
      return id;
    });
  }
  async poAction(access: Access, id: string, action: string, dto: ActionDto) {
    if (['approve', 'cancel'].includes(action) && !this.base.manager(access)) throw new ForbiddenException();
    return this.tx(async (tx) => {
      return idempotent(tx, access.cafeId, { ...dto, action }, 'po.' + action, async () => {
        const po = await tx.purchaseOrder.findFirst({ where: { id, cafeId: access.cafeId }, include: { lines: true } });
        if (!po) throw new NotFoundException();
        const allowed: Record<string, { from: string[]; to: 'SUBMITTED' | 'APPROVED' | 'ORDERED' | 'CANCELLED' }> = {
          submit: { from: ['DRAFT'], to: 'SUBMITTED' }, approve: { from: ['SUBMITTED'], to: 'APPROVED' },
          order: { from: ['APPROVED'], to: 'ORDERED' }, cancel: { from: ['DRAFT', 'SUBMITTED', 'APPROVED', 'ORDERED'], to: 'CANCELLED' },
        };
        const rule = allowed[action];
        if (!rule || !rule.from.includes(po.status)) throw new ConflictException('PO_STATUS');
        if (action === 'cancel' && po.lines.some((l) => new Decimal(l.receivedBase.toString()).gt(0))) throw new ConflictException('PO_HAS_RECEIPTS');
        await tx.purchaseOrder.update({
          where: { id, cafeId: access.cafeId },
          data: {
            status: rule.to,
            ...(action === 'submit' && { submittedAt: new Date() }), ...(action === 'approve' && { approvedBy: access.userId, approvedAt: new Date() }),
            ...(action === 'order' && { orderedAt: new Date() }), ...(action === 'cancel' && { cancelledAt: new Date() }),
          },
        });
        return id;
      });
    });
  }
  /** Receiving is idempotent by requestId. Received quantities are reserved under row locks and cannot exceed ordered amounts. */
  async receive(access: Access, id: string, dto: ReceiveDto) {
    const result = await this.tx(async (tx) => {
      const po = await tx.purchaseOrder.findFirst({ where: { id, cafeId: access.cafeId } });
      if (!po) throw new NotFoundException();
      await this.base.branch(access, po.branchId, tx);
      await lockBranch(tx, access.cafeId, po.branchId);
      return idempotent(tx, access.cafeId, { ...dto, poId: id }, 'po.receive', async () => {
        const current = await tx.purchaseOrder.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!current || !['ORDERED', 'PARTIALLY_RECEIVED'].includes(current.status)) throw new ConflictException('PO_NOT_RECEIVABLE');
        const lineIds = dto.lines.map((l) => l.lineId);
        if (new Set(lineIds).size !== lineIds.length) throw new BadRequestException('DUPLICATE_LINE');
        const poLines = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId: id, cafeId: access.cafeId } });
        const sorted = [...dto.lines].sort((a, b) => a.lineId.localeCompare(b.lineId));
        const ingredients = poLines.map((l) => l.ingredientId).filter((v, i, a) => a.indexOf(v) === i).sort();
        await tx.$queryRaw`SELECT id FROM "Ingredient" WHERE "cafeId"=${access.cafeId} AND id IN (${Prisma.join(ingredients)}) ORDER BY id FOR UPDATE`;
        const prepared: { line: (typeof poLines)[number]; quantity: Decimal; unit: 'G' | 'KG' | 'ML' | 'L' | 'PIECE' | 'PACKAGE' | 'BOTTLE' | 'BAG'; baseQuantity: Decimal; unitCost: Decimal; baseUnitCost: Decimal; expiresAt: Date | null; batchCode: string; note: string }[] = [];
        for (const input of sorted) {
          const line = poLines.find((l) => l.id === input.lineId);
          if (!line) throw new BadRequestException('LINE_INVALID');
          const ing = await lockIngredient(tx, access.cafeId, line.ingredientId);
          const remaining = new Decimal(line.baseQuantity.toString()).sub(line.receivedBase.toString());
          if (!remaining.gt(0)) throw new ConflictException('LINE_COMPLETE');
          const qty = Q4(input.quantity), cost = Q4(input.unitCost);
          if (!qty.gt(0) || cost.isNegative()) throw new BadRequestException('RECEIPT_INVALID');
          const baseQty = convert(qty, input.unit, ing.baseUnit);
          if (baseQty.gt(remaining)) throw new ConflictException('OVER_RECEIPT');
          if (input.expiresAt && Number.isNaN(Date.parse(input.expiresAt + 'T23:59:59Z'))) throw new BadRequestException('EXPIRY_INVALID');
          prepared.push({ line, quantity: qty, unit: input.unit, baseQuantity: baseQty, unitCost: cost, baseUnitCost: Q4(cost.mul(convert(1, input.unit, ing.baseUnit))), expiresAt: input.expiresAt ? new Date(input.expiresAt + 'T23:59:59Z') : null, batchCode: input.batchCode || 'B-' + await nextNumber(tx, access.cafeId, 'BATCH', 'B'), note: input.note });
        }
        const receipt = await tx.purchaseReceipt.create({ data: { cafeId: access.cafeId, purchaseOrderId: id, branchId: po.branchId, supplierId: po.supplierId, requestId: dto.requestId, requestHash: createHash('sha256').update(JSON.stringify({ ...dto, poId: id })).digest('hex'), note: dto.note, receivedBy: access.userId } });
        for (const p of prepared) {
          const batch = await tx.stockBatch.create({
            data: { cafeId: access.cafeId, branchId: po.branchId, ingredientId: p.line.ingredientId, supplierId: po.supplierId, purchaseOrderId: id, code: p.batchCode, receivedQuantity: fmtQ(p.baseQuantity), remainingQuantity: fmtQ(p.baseQuantity), unitCost: fmtQ(p.baseUnitCost), expiresAt: p.expiresAt, note: p.note },
          });
          await tx.purchaseReceiptLine.create({ data: { cafeId: access.cafeId, receiptId: receipt.id, purchaseOrderLineId: p.line.id, ingredientId: p.line.ingredientId, quantity: fmtQ(p.quantity), unit: p.unit, baseQuantity: fmtQ(p.baseQuantity), unitCost: fmtQ(p.unitCost), baseUnitCost: fmtQ(p.baseUnitCost), batchId: batch.id, note: p.note } });
          await tx.purchaseOrderLine.update({ where: { id: p.line.id }, data: { receivedBase: fmtQ(new Decimal(p.line.receivedBase.toString()).add(p.baseQuantity)) } });
          await tx.supplierIngredient.upsert({ where: { supplierId_ingredientId: { supplierId: po.supplierId, ingredientId: p.line.ingredientId } }, update: { lastCost: fmtQ(p.baseUnitCost) }, create: { cafeId: access.cafeId, supplierId: po.supplierId, ingredientId: p.line.ingredientId, lastCost: fmtQ(p.baseUnitCost) } });
          await postMovement(tx, { cafeId: access.cafeId, branchId: po.branchId, ingredientId: p.line.ingredientId, type: 'PURCHASE_RECEIVED', baseQuantity: p.baseQuantity, unitCost: p.baseUnitCost, referenceType: 'PURCHASE_RECEIPT', referenceId: receipt.id, idempotencyKey: 'recv:' + receipt.id + ':' + p.line.id, userId: access.userId, note: dto.note || po.number });
        }
        const updated = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId: id, cafeId: access.cafeId } });
        const complete = updated.every((l) => new Decimal(l.receivedBase.toString()).gte(l.baseQuantity.toString()));
        await tx.purchaseOrder.update({ where: { id, cafeId: access.cafeId }, data: { status: complete ? 'RECEIVED' : 'PARTIALLY_RECEIVED' } });
        return receipt.id;
      });
    });
    return this.po(access, id).then((po) => ({ po, receiptId: result.id }));
  }
  async transferList(access: Access, q: Query) {
    const page = Number(q.page ?? PAGE.page), limit = Number(q.limit ?? PAGE.limit);
    let ids: string[];
    if (q.branchId) { await this.base.branch(access, String(q.branchId)); ids = [String(q.branchId)]; }
    else ids = (await this.base.allowedBranches(this.base.repo.db as unknown as Tx, access)).map((b) => b.id);
    const where: Prisma.StockTransferWhereInput = { cafeId: access.cafeId, OR: [{ fromBranchId: { in: ids } }, { toBranchId: { in: ids } }], ...(q.filter && q.filter !== 'all' && { status: q.filter as Prisma.StockTransferWhereInput['status'] }) };
    const [data, total] = await Promise.all([
      this.base.repo.db.stockTransfer.findMany({ where, include: { fromBranch: { select: { name: true } }, toBranch: { select: { name: true } }, _count: { select: { lines: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit }),
      this.base.repo.db.stockTransfer.count({ where }),
    ]);
    return { data, meta: meta(page, limit, total) };
  }
  async transfer(access: Access, id: string) {
    const t = await this.base.repo.db.stockTransfer.findFirst({ where: { id, cafeId: access.cafeId }, include: transferInclude });
    if (!t) throw new NotFoundException();
    await this.base.branch(access, t.fromBranchId);
    await this.base.branch(access, t.toBranchId);
    return t;
  }
  async createTransfer(access: Access, dto: { requestId: string; fromBranchId: string; toBranchId: string; notes: string; lines: { ingredientId: string; quantity: string; unit: 'G' | 'KG' | 'ML' | 'L' | 'PIECE' | 'PACKAGE' | 'BOTTLE' | 'BAG'; note?: string }[] }) {
    if (!this.base.manager(access)) throw new ForbiddenException();
    if (dto.fromBranchId === dto.toBranchId) throw new BadRequestException('SAME_BRANCH');
    const result = await this.tx(async (tx) => {
      await this.base.branch(access, dto.fromBranchId, tx);
      await this.base.branch(access, dto.toBranchId, tx);
      return idempotent(tx, access.cafeId, dto, 'transfer', async () => {
        const ids = dto.lines.map((l) => l.ingredientId);
        const ingredients = await tx.ingredient.findMany({ where: { cafeId: access.cafeId, id: { in: ids }, archivedAt: null, isActive: true } });
        const lines = prepareLines(dto.lines, ingredients, 'TR');
        const number = await nextNumber(tx, access.cafeId, 'TR', 'TR');
        const tr = await tx.stockTransfer.create({
          data: { cafeId: access.cafeId, number, fromBranchId: dto.fromBranchId, toBranchId: dto.toBranchId, notes: dto.notes, createdBy: access.userId, lines: { create: lines.map((l) => ({ branchId: dto.fromBranchId, ingredientId: l.ingredientId, quantity: l.quantity, unit: l.unit, baseQuantity: l.baseQuantity })) } },
        });
        return tr.id;
      });
    });
    return this.transfer(access, result.id);
  }
  async transferAction(access: Access, id: string, action: string, dto: ActionDto) {
    if (['approve', 'reject', 'cancel'].includes(action) && !this.base.manager(access)) throw new ForbiddenException();
    return this.tx(async (tx) => {
      const tr = await tx.stockTransfer.findFirst({ where: { id, cafeId: access.cafeId }, include: { lines: true } });
      if (!tr) throw new NotFoundException();
      await this.base.branch(access, tr.fromBranchId, tx);
      await this.base.branch(access, tr.toBranchId, tx);
      return idempotent(tx, access.cafeId, { ...dto, action, transferId: id }, 'transfer.' + action, async () => {
        const current = await tx.stockTransfer.findFirst({ where: { id, cafeId: access.cafeId }, include: { lines: true } });
        if (!current) throw new NotFoundException();
        const now = new Date();
        if (action === 'approve') {
          if (current.status !== 'PENDING') throw new ConflictException('TRANSFER_STATUS');
          await tx.stockTransfer.update({ where: { id, cafeId: access.cafeId }, data: { status: 'APPROVED', approvedBy: access.userId, approvedAt: now } });
        } else if (action === 'reject') {
          if (current.status !== 'PENDING') throw new ConflictException('TRANSFER_STATUS');
          await tx.stockTransfer.update({ where: { id, cafeId: access.cafeId }, data: { status: 'REJECTED', rejectedBy: access.userId, rejectedAt: now, rejectReason: dto.reason, closedAt: now } });
        } else if (action === 'cancel') {
          if (!['PENDING', 'APPROVED'].includes(current.status)) throw new ConflictException('TRANSFER_STATUS');
          await tx.stockTransfer.update({ where: { id, cafeId: access.cafeId }, data: { status: 'CANCELLED', cancelledBy: access.userId, cancelledAt: now, cancelReason: dto.reason, closedAt: now } });
        } else if (action === 'dispatch') {
          if (!['APPROVED'].includes(current.status)) throw new ConflictException('TRANSFER_STATUS');
          const from = await lockBranch(tx, access.cafeId, current.fromBranchId);
          void from;
          const sorted = [...current.lines].sort((a, b) => a.ingredientId.localeCompare(b.ingredientId));
          for (const [i, l] of sorted.entries()) {
            const ing = await lockIngredient(tx, access.cafeId, l.ingredientId);
            if (ing.archivedAt) throw new BadRequestException('INGREDIENT_ARCHIVED');
            const bal = await tx.stockBalance.findUnique({ where: { cafeId_branchId_ingredientId: { cafeId: access.cafeId, branchId: current.fromBranchId, ingredientId: l.ingredientId } } });
            const cost = new Decimal(String(bal?.avgCost ?? 0));
            const { movement } = await postMovement(tx, { cafeId: access.cafeId, branchId: current.fromBranchId, ingredientId: l.ingredientId, type: 'TRANSFER_OUT', baseQuantity: new Decimal(l.baseQuantity.toString()).neg(), unitCost: new Decimal(cost.toString()), referenceType: 'TRANSFER', referenceId: id, idempotencyKey: `trout:${id}:${l.id}`, userId: access.userId, note: current.number + (dto.reason ? ' · ' + dto.reason : '') });
            await this.stock.deductBatches(tx, access.cafeId, current.fromBranchId, l.ingredientId, new Decimal(l.baseQuantity.toString()));
            await tx.stockTransferLine.update({ where: { id: l.id }, data: { unitCost: cost.toString() } });
            await this.holdTransit(tx, access.cafeId, current.toBranchId, l.ingredientId, new Decimal(l.baseQuantity.toString()), true);
            void movement; void i;
          }
          await tx.stockTransfer.update({ where: { id, cafeId: access.cafeId }, data: { status: 'IN_TRANSIT', dispatchedBy: access.userId, dispatchedAt: now } });
        } else throw new BadRequestException('ACTION_INVALID');
        return id;
      });
    });
  }
  /** Track goods physically in transit at the destination; this is not available stock. */
  private async holdTransit(tx: Tx, cafeId: string, branchId: string, ingredientId: string, qty: Decimal, add = true) {
    await tx.stockBalance.upsert({ where: { cafeId_branchId_ingredientId: { cafeId, branchId, ingredientId } }, update: {}, create: { cafeId, branchId, ingredientId } });
    await tx.$executeRaw`UPDATE "StockBalance" SET "inTransit" = "inTransit" ${add ? Prisma.sql`+ ${fmtQ(qty)}` : Prisma.sql`- ${fmtQ(qty)}`} WHERE "cafeId"=${cafeId} AND "branchId"=${branchId} AND "ingredientId"=${ingredientId}`;
  }
  async receiveTransfer(access: Access, id: string, dto: { requestId: string; note: string; lines: { lineId: string; quantity: string; note?: string }[] }) {
    const result = await this.tx(async (tx) => {
      const tr = await tx.stockTransfer.findFirst({ where: { id, cafeId: access.cafeId }, include: { lines: true } });
      if (!tr) throw new NotFoundException();
      await this.base.branch(access, tr.toBranchId, tx);
      await lockBranch(tx, access.cafeId, tr.toBranchId);
      return idempotent(tx, access.cafeId, { ...dto, transferId: id }, 'transfer.receive', async () => {
        const current = await tx.stockTransfer.findFirst({ where: { id, cafeId: access.cafeId }, include: { lines: true } });
        if (!current || !['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(current.status)) throw new ConflictException('TRANSFER_STATUS');
        const lineIds = dto.lines.map((l) => l.lineId);
        if (new Set(lineIds).size !== lineIds.length) throw new BadRequestException('DUPLICATE_LINE');
        const sorted = [...dto.lines].sort((a, b) => a.lineId.localeCompare(b.lineId));
        const prepared: { line: (typeof current.lines)[number]; baseQty: Decimal }[] = [];
        for (const input of sorted) {
          const line = current.lines.find((l) => l.id === input.lineId);
          if (!line) throw new BadRequestException('LINE_INVALID');
          const ing = await lockIngredient(tx, access.cafeId, line.ingredientId);
          const remaining = new Decimal(line.baseQuantity.toString()).sub(line.receivedBase.toString());
          if (!remaining.gt(0)) throw new ConflictException('LINE_COMPLETE');
          const qty = Q4(input.quantity);
          if (!qty.gt(0)) throw new BadRequestException('QUANTITY_INVALID');
          if (qty.gt(remaining)) throw new ConflictException('OVER_RECEIPT');
          void ing;
          prepared.push({ line, baseQty: qty });
        }
        const receipt = await tx.stockTransferReceipt.create({ data: { cafeId: access.cafeId, transferId: id, branchId: current.toBranchId, requestId: dto.requestId, requestHash: createHash('sha256').update(JSON.stringify({ ...dto, transferId: id })).digest('hex'), note: dto.note, receivedBy: access.userId } });
        for (const p of prepared) {
          const cost = new Decimal(String(p.line.unitCost));
          const batch = await tx.stockBatch.create({ data: { cafeId: access.cafeId, branchId: current.toBranchId, ingredientId: p.line.ingredientId, code: 'T-' + await nextNumber(tx, access.cafeId, 'BATCH', 'B'), receivedQuantity: fmtQ(p.baseQty), remainingQuantity: fmtQ(p.baseQty), unitCost: fmtQ(cost), note: current.number } });
          await tx.stockTransferReceiptLine.create({ data: { cafeId: access.cafeId, receiptId: receipt.id, transferLineId: p.line.id, branchId: current.toBranchId, ingredientId: p.line.ingredientId, baseQuantity: fmtQ(p.baseQty), unitCost: fmtQ(cost), batchId: batch.id, note: '' } });
          await tx.stockTransferLine.update({ where: { id: p.line.id }, data: { receivedBase: fmtQ(new Decimal(p.line.receivedBase.toString()).add(p.baseQty)) } });
          await this.holdTransit(tx, access.cafeId, current.toBranchId, p.line.ingredientId, p.baseQty, false);
          await postMovement(tx, { cafeId: access.cafeId, branchId: current.toBranchId, ingredientId: p.line.ingredientId, type: 'TRANSFER_IN', baseQuantity: p.baseQty, unitCost: cost, referenceType: 'TRANSFER_RECEIPT', referenceId: receipt.id, idempotencyKey: `trin:${receipt.id}:${p.line.id}`, userId: access.userId, note: current.number });
        }
        const updated = await tx.stockTransferLine.findMany({ where: { transferId: id, cafeId: access.cafeId } });
        const complete = updated.every((l) => new Decimal(l.receivedBase.toString()).gte(l.baseQuantity.toString()));
        await tx.stockTransfer.update({ where: { id, cafeId: access.cafeId }, data: { status: complete ? 'RECEIVED' : 'PARTIALLY_RECEIVED', ...(complete && { receivedBy: access.userId, receivedAt: new Date() }) } });
        return receipt.id;
      });
    });
    return { transfer: await this.transfer(access, id), receiptId: result.id };
  }
  /** Manager closes a partially received transfer after counting discrepancies; unreceived quantities are recorded as a discrepancy. */
  async closeTransfer(access: Access, id: string, dto: ActionDto) {
    if (!this.base.manager(access)) throw new ForbiddenException();
    return this.tx(async (tx) => {
      return idempotent(tx, access.cafeId, { ...dto, transferId: id }, 'transfer.close', async () => {
        const tr = await tx.stockTransfer.findFirst({ where: { id, cafeId: access.cafeId }, include: { lines: true } });
        if (!tr) throw new NotFoundException();
        if (tr.status !== 'PARTIALLY_RECEIVED') throw new ConflictException('TRANSFER_STATUS');
        const missing = tr.lines.filter((l) => new Decimal(l.receivedBase.toString()).lt(l.baseQuantity.toString()));
        for (const l of missing) {
          const missingQty = new Decimal(l.baseQuantity.toString()).sub(l.receivedBase.toString());
          await this.holdTransit(tx, access.cafeId, tr.toBranchId, l.ingredientId, missingQty, false);
          await tx.inventoryAlert.upsert({ where: { cafeId_dedupeKey: { cafeId: access.cafeId, dedupeKey: `disc:${id}:${l.id}` } }, update: {}, create: { cafeId: access.cafeId, branchId: tr.toBranchId, ingredientId: l.ingredientId, type: 'DISCREPANCY', severity: 'WARNING', dedupeKey: `disc:${id}:${l.id}`, title: `کسری انتقال ${tr.number}`, detail: `کمبود ${missingQty.toString()} (واحد پایه) · ${dto.reason}`, referenceType: 'TRANSFER', referenceId: id } });
        }
        await tx.stockTransfer.update({ where: { id, cafeId: access.cafeId }, data: { status: 'CLOSED', closedAt: new Date(), receivedBy: access.userId, receivedAt: tr.receivedAt ?? new Date(), notes: (tr.notes ? tr.notes + ' · ' : '') + dto.reason } });
        return id;
      });
    });
  }
}
