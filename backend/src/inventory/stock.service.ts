import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import type { AdjustmentDto, ReversalDto, WasteDto } from './inventory.dto';
import type { Access } from './inventory.policy';
import { PAGE, dateRange, idempotent, lockBranch, lockIngredient, meta, postMovement, settingsFor, textSearch, type Tx } from './inventory.repository';
import { InventoryService } from './inventory.service';
import { Q4, convert, fmtQ } from './units';

type Query = Record<string, string | number | undefined>;
export interface BatchAllocation { batchId: string; code: string; quantity: string; unitCost: string }

@Injectable()
export class StockService {
  constructor(private readonly base: InventoryService) {}
  private tx<T>(fn: (tx: Tx) => Promise<T>) { return this.base.tx(fn); }
  /** FEFO allocation: earliest expiry first, then receipt order. Callers hold the branch lock. */
  async deductBatches(tx: Tx, cafeId: string, branchId: string, ingredientId: string, baseQty: Decimal, preferredBatchId?: string): Promise<BatchAllocation[]> {
    const batches = await tx.$queryRaw<{ id: string; code: string; remainingQuantity: Decimal; unitCost: Decimal }[]>`
      SELECT id, code, "remainingQuantity", "unitCost" FROM "StockBatch"
      WHERE "cafeId"=${cafeId} AND "branchId"=${branchId} AND "ingredientId"=${ingredientId} AND "remainingQuantity">0
      ORDER BY ("expiresAt" IS NULL), "expiresAt" ASC, "receivedAt" ASC, id ASC FOR UPDATE`;
    let left = Q4(baseQty);
    const out: BatchAllocation[] = [];
    const ordered = preferredBatchId ? [...batches.filter((b) => b.id === preferredBatchId), ...batches.filter((b) => b.id !== preferredBatchId)] : batches;
    for (const b of ordered) {
      if (!left.gt(0)) break;
      const remaining = Q4(String(b.remainingQuantity));
      const take = Decimal.min(remaining, left);
      if (!take.gt(0)) continue;
      await tx.stockBatch.update({ where: { id: b.id }, data: { remainingQuantity: fmtQ(new Decimal(b.remainingQuantity.toString()).sub(take)) } });
      out.push({ batchId: b.id, code: b.code, quantity: fmtQ(take), unitCost: b.unitCost.toString() });
      left = left.sub(take);
    }
    return out;
  }
  async stock(access: Access, q: Query) {
    const page = Number(q.page ?? PAGE.page), limit = Number(q.limit ?? PAGE.limit);
    const branches = await this.base.allowedBranches(this.base.repo.db as unknown as Tx, access, q.branchId ? [String(q.branchId)] : undefined);
    const ids = q.branchId ? [String(q.branchId)] : branches.map((b) => b.id);
    const search = textSearch(q.search as string | undefined);
    const now = new Date();
    const { expiryAlertDays } = await settingsFor(this.base.repo.db as unknown as Tx, access.cafeId);
    const soon = new Date(now.getTime() + expiryAlertDays * 86400000);
    const balances = await this.base.repo.db.stockBalance.findMany({
      where: { cafeId: access.cafeId, branchId: { in: ids }, ...(q.ingredientId && { ingredientId: String(q.ingredientId) }), ...(search && { ingredient: { OR: [{ name: { contains: search, mode: 'insensitive' } }, { code: { contains: search, mode: 'insensitive' } }] } }) },
      include: { ingredient: { select: { name: true, code: true, baseUnit: true, minStock: true, preferredStock: true, isActive: true, archivedAt: true } }, branch: { select: { name: true, code: true } } },
    });
    const batchGroups = balances.length
      ? await this.base.repo.db.stockBatch.groupBy({ by: ['branchId', 'ingredientId'], where: { cafeId: access.cafeId, branchId: { in: ids }, remainingQuantity: { gt: 0 } }, _count: { _all: true } })
      : [];
    const batchStats = await this.base.repo.db.$queryRaw<{ branchId: string; ingredientId: string; expired: bigint; soon: bigint }[]>`
      SELECT "branchId", "ingredientId",
        COUNT(*) FILTER (WHERE "expiresAt" IS NOT NULL AND "expiresAt" < ${now}) AS expired,
        COUNT(*) FILTER (WHERE "expiresAt" IS NOT NULL AND "expiresAt" >= ${now} AND "expiresAt" <= ${soon}) AS soon
      FROM "StockBatch" WHERE "cafeId"=${access.cafeId} AND "remainingQuantity">0 GROUP BY "branchId", "ingredientId"`;
    const rows = balances.map((b) => {
      const qty = new Decimal(b.quantity.toString());
      const min = new Decimal(b.ingredient.minStock.toString());
      const status = qty.lte(0) ? 'out' : qty.lte(min) ? 'low' : 'ok';
      const bs = batchStats.find((s) => s.branchId === b.branchId && s.ingredientId === b.ingredientId);
      return {
        id: b.id, branchId: b.branchId, branchName: b.branch.name, ingredientId: b.ingredientId, ingredientName: b.ingredient.name,
        ingredientCode: b.ingredient.code, unit: b.ingredient.baseUnit, quantity: qty.toString(), inTransit: b.inTransit.toString(),
        total: qty.add(b.inTransit.toString()).toString(), reserved: '0', avgCost: b.avgCost.toString(),
        lastMovementAt: b.lastMovementAt?.toISOString() ?? null, minStock: min.toString(), preferredStock: b.ingredient.preferredStock.toString(),
        status, archived: !!b.ingredient.archivedAt, isActive: b.ingredient.isActive,
        batches: batchGroups.find((g) => g.branchId === b.branchId && g.ingredientId === b.ingredientId)?._count._all ?? 0,
        expiredBatches: Number(bs?.expired ?? 0), expiringBatches: Number(bs?.soon ?? 0),
      };
    });
    const filtered = rows.filter((r) => {
      if (q.stock === 'low') return r.status === 'low'; if (q.stock === 'out') return r.status === 'out'; if (q.stock === 'ok') return r.status === 'ok';
      if (q.stock === 'expiring') return r.expiringBatches > 0; if (q.stock === 'expired') return r.expiredBatches > 0;
      if (q.filter === 'low') return r.status !== 'ok'; if (q.filter === 'out') return r.status === 'out';
      return true;
    });
    filtered.sort((a, b) => q.sort === 'name' ? a.ingredientName.localeCompare(b.ingredientName, 'fa') : q.sort === 'quantity' ? Number(a.quantity) - Number(b.quantity) : b.lastMovementAt?.localeCompare(a.lastMovementAt ?? '') ?? 0);
    const data = filtered.slice((page - 1) * limit, page * limit);
    const totals = {
      value: filtered.reduce((s, r) => s.add(new Decimal(r.avgCost).mul(r.quantity)), new Decimal(0)).toDecimalPlaces(2).toString(),
      low: filtered.filter((r) => r.status === 'low').length, out: filtered.filter((r) => r.status === 'out').length,
      expiring: filtered.filter((r) => r.expiringBatches > 0).length, expired: filtered.filter((r) => r.expiredBatches > 0).length,
    };
    return { data, meta: meta(page, limit, filtered.length), totals, branches };
  }
  async movements(access: Access, q: Query) {
    const page = Number(q.page ?? PAGE.page), limit = Number(q.limit ?? PAGE.limit), search = textSearch(q.search as string | undefined);
    const ids = q.branchId ? [String(q.branchId)] : (await this.base.allowedBranches(this.base.repo.db as unknown as Tx, access)).map((b) => b.id);
    if (q.branchId) await this.base.branch(access, String(q.branchId));
    const where: Prisma.StockMovementWhereInput = {
      cafeId: access.cafeId, branchId: { in: ids }, ...(q.ingredientId && { ingredientId: String(q.ingredientId) }),
      ...(q.type && { type: q.type as Prisma.StockMovementWhereInput['type'] }),
      ...(Object.keys(dateRange(q.dateFrom as string | undefined, q.dateTo as string | undefined)).length && { createdAt: dateRange(q.dateFrom as string | undefined, q.dateTo as string | undefined) }),
      ...(search && { ingredient: { OR: [{ name: { contains: search, mode: 'insensitive' } }, { code: { contains: search, mode: 'insensitive' } }] } }),
    };
    const [data, total] = await Promise.all([
      this.base.repo.db.stockMovement.findMany({ where, include: { ingredient: { select: { name: true, baseUnit: true, code: true } }, branch: { select: { name: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit }),
      this.base.repo.db.stockMovement.count({ where }),
    ]);
    return { data, meta: meta(page, limit, total) };
  }
  async adjust(access: Access, dto: AdjustmentDto) {
    if (['STOCK_COUNT_ADJUSTMENT', 'OPENING_BALANCE'].includes(dto.type) && !this.base.manager(access)) throw new ForbiddenException();
    if (dto.type === 'MANUAL_DECREASE' && dto.unitCost && !this.base.manager(access)) throw new ForbiddenException();
    const result = await this.tx(async (tx) => {
      await lockBranch(tx, access.cafeId, dto.branchId);
      await this.base.branch(access, dto.branchId, tx);
      return idempotent(tx, access.cafeId, dto, 'adjust', async () => {
        const ing = await lockIngredient(tx, access.cafeId, dto.ingredientId);
        if (ing.archivedAt) throw new BadRequestException('INGREDIENT_ARCHIVED');
        const baseQty = convert(dto.quantity, dto.unit, ing.baseUnit);
        let signed = baseQty;
        if (dto.type === 'MANUAL_DECREASE') signed = baseQty.neg();
        if (dto.type === 'STOCK_COUNT_ADJUSTMENT') {
          const bal = await tx.stockBalance.findUnique({ where: { cafeId_branchId_ingredientId: { cafeId: access.cafeId, branchId: dto.branchId, ingredientId: dto.ingredientId } } });
          signed = baseQty.sub(bal?.quantity.toString() ?? 0);
          if (signed.isZero()) throw new ConflictException('NO_CHANGE');
        }
        const cost = dto.unitCost ? Q4(dto.unitCost) : null;
        if (cost && cost.isNegative()) throw new BadRequestException('COST_INVALID');
        const { movement } = await postMovement(tx, {
          cafeId: access.cafeId, branchId: dto.branchId, ingredientId: dto.ingredientId, type: dto.type,
          baseQuantity: signed, unitCost: cost, referenceType: 'ADJUSTMENT', idempotencyKey: 'adj:' + dto.requestId,
          userId: access.userId, note: dto.note, allowNegative: dto.allowNegative, role: access.role,
        });
        if (signed.lt(0)) await this.deductBatches(tx, access.cafeId, dto.branchId, dto.ingredientId, signed.abs());
        return movement.id;
      });
    });
    return this.base.repo.db.stockMovement.findUniqueOrThrow({ where: { id: result.id } });
  }
  async reverse(access: Access, movementId: string, dto: ReversalDto) {
    if (!this.base.manager(access)) throw new ForbiddenException();
    const result = await this.tx(async (tx) => {
      const original = await tx.stockMovement.findFirst({ where: { id: movementId, cafeId: access.cafeId } });
      if (!original) throw new NotFoundException();
      await lockBranch(tx, access.cafeId, original.branchId);
      return idempotent(tx, access.cafeId, { ...dto, operation: 'reverse', movementId }, 'reverse', async () => {
        if (await tx.stockMovement.findUnique({ where: { reversalOfId: original.id } })) throw new ConflictException('ALREADY_REVERSED');
        await lockIngredient(tx, access.cafeId, original.ingredientId);
        if (['PURCHASE_RECEIVED', 'TRANSFER_IN', 'TRANSFER_OUT', 'SALE_CONSUMPTION'].includes(original.type)) throw new BadRequestException('REVERSAL_TYPE');
        const { movement } = await postMovement(tx, {
          cafeId: access.cafeId, branchId: original.branchId, ingredientId: original.ingredientId, type: 'REVERSAL',
          baseQuantity: new Decimal(original.quantity.toString()).neg(), unitCost: original.unitCost ? new Decimal(original.unitCost.toString()) : null,
          referenceType: 'REVERSAL', referenceId: original.id, idempotencyKey: 'rev:' + dto.requestId, userId: access.userId,
          note: dto.note, reversalOfId: original.id, role: access.role,
        });
        if (new Decimal(original.quantity.toString()).gt(0)) await this.deductBatches(tx, access.cafeId, original.branchId, original.ingredientId, new Decimal(original.quantity.toString()));
        return movement.id;
      });
    });
    return this.base.repo.db.stockMovement.findUniqueOrThrow({ where: { id: result.id } });
  }
  async waste(access: Access, dto: WasteDto) {
    if (access.role === 'CAFE_STAFF') throw new ForbiddenException();
    const result = await this.tx(async (tx) => {
      await lockBranch(tx, access.cafeId, dto.branchId);
      await this.base.branch(access, dto.branchId, tx);
      return idempotent(tx, access.cafeId, dto, 'waste', async () => {
        const ing = await lockIngredient(tx, access.cafeId, dto.ingredientId);
        if (ing.archivedAt) throw new BadRequestException('INGREDIENT_ARCHIVED');
        const baseQty = convert(dto.quantity, dto.unit, ing.baseUnit);
        if (dto.batchId) {
          const batch = await tx.stockBatch.findFirst({ where: { id: dto.batchId, cafeId: access.cafeId, branchId: dto.branchId, ingredientId: dto.ingredientId } });
          if (!batch) throw new BadRequestException('BATCH_INVALID');
          if (new Decimal(batch.remainingQuantity.toString()).lt(baseQty)) throw new ConflictException('BATCH_QUANTITY');
        }
        const bal = await tx.stockBalance.findUnique({ where: { cafeId_branchId_ingredientId: { cafeId: access.cafeId, branchId: dto.branchId, ingredientId: dto.ingredientId } } });
        const cost = bal?.avgCost ? new Decimal(bal.avgCost.toString()) : null;
        const { movement } = await postMovement(tx, {
          cafeId: access.cafeId, branchId: dto.branchId, ingredientId: dto.ingredientId, type: 'WASTE',
          baseQuantity: baseQty.neg(), unitCost: cost, referenceType: 'WASTE', idempotencyKey: 'waste:' + dto.requestId,
          userId: access.userId, note: dto.reason + (dto.description ? ' · ' + dto.description : ''), allowNegative: false, role: access.role,
        });
        await this.deductBatches(tx, access.cafeId, dto.branchId, dto.ingredientId, baseQty, dto.batchId);
        const rec = await tx.wasteRecord.create({
          data: { cafeId: access.cafeId, branchId: dto.branchId, ingredientId: dto.ingredientId, batchId: dto.batchId ?? null,
            quantity: fmtQ(Q4(dto.quantity)), unit: dto.unit, baseQuantity: fmtQ(baseQty), reason: dto.reason,
            description: dto.description, evidenceUrl: dto.evidenceUrl, userId: access.userId, movementId: movement.id },
        });
        return rec.id;
      });
    });
    return this.base.repo.db.wasteRecord.findUniqueOrThrow({ where: { id: result.id }, include: { ingredient: { select: { name: true, baseUnit: true } }, branch: { select: { name: true } } } });
  }
  async wasteList(access: Access, q: Query) {
    const page = Number(q.page ?? PAGE.page), limit = Number(q.limit ?? PAGE.limit);
    if (q.branchId) await this.base.branch(access, String(q.branchId));
    const ids = q.branchId ? [String(q.branchId)] : (await this.base.allowedBranches(this.base.repo.db as unknown as Tx, access)).map((b) => b.id);
    const range = dateRange(q.dateFrom as string | undefined, q.dateTo as string | undefined);
    const where: Prisma.WasteRecordWhereInput = { cafeId: access.cafeId, branchId: { in: ids }, ...(q.ingredientId && { ingredientId: String(q.ingredientId) }), ...(q.reason && { reason: q.reason as Prisma.WasteRecordWhereInput['reason'] }), ...(Object.keys(range).length && { createdAt: range }) };
    const [data, total, grouped] = await Promise.all([
      this.base.repo.db.wasteRecord.findMany({ where, include: { ingredient: { select: { name: true, baseUnit: true } }, branch: { select: { name: true } }, batch: { select: { code: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit }),
      this.base.repo.db.wasteRecord.count({ where }),
      this.base.repo.db.wasteRecord.groupBy({ by: ['reason'], where, _sum: { baseQuantity: true }, _count: { _all: true } }),
    ]);
    return { data, meta: meta(page, limit, total), byReason: grouped.map((g) => ({ reason: g.reason, quantity: g._sum.baseQuantity?.toString() ?? '0', count: g._count._all })) };
  }
  async batches(access: Access, q: Query) {
    const page = Number(q.page ?? PAGE.page), limit = Number(q.limit ?? PAGE.limit);
    if (q.branchId) await this.base.branch(access, String(q.branchId));
    const ids = q.branchId ? [String(q.branchId)] : (await this.base.allowedBranches(this.base.repo.db as unknown as Tx, access)).map((b) => b.id);
    const now = new Date();
    const { expiryAlertDays } = await settingsFor(this.base.repo.db as unknown as Tx, access.cafeId);
    const soon = new Date(now.getTime() + expiryAlertDays * 86400000);
    const where: Prisma.StockBatchWhereInput = { cafeId: access.cafeId, branchId: { in: ids }, ...(q.ingredientId && { ingredientId: String(q.ingredientId) }), ...(q.filter !== 'all' && { remainingQuantity: { gt: 0 } }) };
    const all = await this.base.repo.db.stockBatch.findMany({ where, include: { ingredient: { select: { name: true, baseUnit: true } }, branch: { select: { name: true } }, supplier: { select: { name: true } }, purchaseOrder: { select: { number: true } } }, orderBy: [{ expiresAt: 'asc' }, { receivedAt: 'asc' }] });
    const withStatus = all.map((b) => ({ ...b, status: b.expiresAt && b.expiresAt < now ? 'expired' : b.expiresAt && b.expiresAt <= soon ? 'expiring' : b.expiresAt ? 'fresh' : 'undated' }));
    const filtered = withStatus.filter((b) => q.stock === 'expired' ? b.status === 'expired' : q.stock === 'expiring' ? b.status === 'expiring' : q.stock === 'undated' ? b.status === 'undated' : true);
    return { data: filtered.slice((page - 1) * limit, page * limit), meta: meta(page, limit, filtered.length), summary: { expired: withStatus.filter((b) => b.status === 'expired').length, expiring: withStatus.filter((b) => b.status === 'expiring').length } };
  }
  async refreshAlerts(access: Access, q: Query) {
    const now = new Date();
    const ids = q.branchId ? [String(q.branchId)] : (await this.base.allowedBranches(this.base.repo.db as unknown as Tx, access)).map((b) => b.id);
    if (q.branchId) await this.base.branch(access, String(q.branchId));
    const { expiryAlertDays } = await settingsFor(this.base.repo.db as unknown as Tx, access.cafeId);
    const soon = new Date(now.getTime() + expiryAlertDays * 86400000);
    const [balances, batches, pos, transfers] = await Promise.all([
      this.base.repo.db.stockBalance.findMany({ where: { cafeId: access.cafeId, branchId: { in: ids }, ingredient: { archivedAt: null, isActive: true } }, include: { ingredient: { select: { name: true, minStock: true, baseUnit: true } } } }),
      this.base.repo.db.stockBatch.findMany({ where: { cafeId: access.cafeId, branchId: { in: ids }, remainingQuantity: { gt: 0 }, expiresAt: { lte: soon } }, include: { ingredient: { select: { name: true, baseUnit: true } } } }),
      this.base.repo.db.purchaseOrder.findMany({ where: { cafeId: access.cafeId, branchId: { in: ids }, status: { in: ['SUBMITTED', 'APPROVED', 'ORDERED', 'PARTIALLY_RECEIVED'] } }, select: { id: true, number: true, status: true, branchId: true } }),
      this.base.repo.db.stockTransfer.findMany({ where: { cafeId: access.cafeId, status: { in: ['PENDING', 'APPROVED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'] }, OR: [{ fromBranchId: { in: ids } }, { toBranchId: { in: ids } }] }, select: { id: true, number: true, status: true, fromBranchId: true, toBranchId: true } }),
    ]);
    const desired: { branchId: string; ingredientId: string | null; type: 'LOW_STOCK' | 'OUT_OF_STOCK' | 'EXPIRING_SOON' | 'EXPIRED' | 'PO_PENDING' | 'TRANSFER_PENDING'; severity: 'INFO' | 'WARNING' | 'CRITICAL'; dedupeKey: string; title: string; detail: string; referenceType?: string; referenceId?: string }[] = [];
    for (const b of balances) {
      const qty = new Decimal(b.quantity.toString()), min = new Decimal(b.ingredient.minStock.toString());
      if (qty.lte(0)) desired.push({ branchId: b.branchId, ingredientId: b.ingredientId, type: 'OUT_OF_STOCK', severity: 'CRITICAL', dedupeKey: `out:${b.branchId}:${b.ingredientId}`, title: `اتمام موجودی ${b.ingredient.name}`, detail: `موجودی ${qty.toString()} ${b.ingredient.baseUnit}` });
      else if (min.gt(0) && qty.lte(min)) desired.push({ branchId: b.branchId, ingredientId: b.ingredientId, type: 'LOW_STOCK', severity: 'WARNING', dedupeKey: `low:${b.branchId}:${b.ingredientId}`, title: `موجودی کم ${b.ingredient.name}`, detail: `موجودی ${qty.toString()} از حداقل ${min.toString()}` });
    }
    for (const b of batches) {
      const expired = b.expiresAt! < now;
      desired.push({ branchId: b.branchId, ingredientId: b.ingredientId, type: expired ? 'EXPIRED' : 'EXPIRING_SOON', severity: expired ? 'CRITICAL' : 'WARNING', dedupeKey: `${expired ? 'exp' : 'soon'}:${b.id}`, title: `${expired ? 'منقضی' : 'نزدیک انقضا'} · ${b.ingredient.name}`, detail: `بچ ${b.code} · باقی‌مانده ${b.remainingQuantity.toString()} ${b.ingredient.baseUnit}` });
    }
    for (const p of pos) desired.push({ branchId: p.branchId, ingredientId: null, type: 'PO_PENDING', severity: 'INFO', dedupeKey: `po:${p.id}:${p.status}`, title: `سفارش خرید ${p.number} در وضعیت ${p.status}`, detail: '', referenceType: 'PO', referenceId: p.id });
    for (const t of transfers) desired.push({ branchId: t.fromBranchId, ingredientId: null, type: 'TRANSFER_PENDING', severity: 'INFO', dedupeKey: `tr:${t.id}:${t.status}`, title: `انتقال ${t.number} در وضعیت ${t.status}`, detail: '', referenceType: 'TRANSFER', referenceId: t.id });
    await this.base.repo.db.$transaction(async (tx) => {
      for (const a of desired) {
        await tx.inventoryAlert.upsert({ where: { cafeId_dedupeKey: { cafeId: access.cafeId, dedupeKey: a.dedupeKey } }, update: { title: a.title, detail: a.detail, severity: a.severity }, create: { cafeId: access.cafeId, ...a } });
      }
      const keys = desired.map((d) => d.dedupeKey);
      await tx.inventoryAlert.updateMany({ where: { cafeId: access.cafeId, branchId: { in: ids }, resolvedAt: null, dedupeKey: { notIn: keys }, type: { notIn: ['DISCREPANCY'] } }, data: { resolvedAt: now } });
    });
    return this.alerts(access, { ...q, state: q.state ?? 'open' });
  }
  async alerts(access: Access, q: Query) {
    const ids = q.branchId ? [String(q.branchId)] : (await this.base.allowedBranches(this.base.repo.db as unknown as Tx, access)).map((b) => b.id);
    if (q.branchId) await this.base.branch(access, String(q.branchId));
    const where: Prisma.InventoryAlertWhereInput = {
      cafeId: access.cafeId, branchId: { in: ids },
      ...(q.type && { type: q.type as Prisma.InventoryAlertWhereInput['type'] }),
      ...(q.state !== 'all' && q.state !== 'resolved' && { resolvedAt: null }),
      ...(q.state === 'resolved' && { resolvedAt: { not: null } }),
      ...(q.state === 'acknowledged' && { acknowledgedAt: { not: null }, resolvedAt: null }),
    };
    const [data, active] = await Promise.all([
      this.base.repo.db.inventoryAlert.findMany({ where, include: { ingredient: { select: { name: true } }, branch: { select: { name: true } } }, orderBy: [{ resolvedAt: 'asc' }, { createdAt: 'desc' }], take: 300 }),
      this.base.repo.db.inventoryAlert.groupBy({ by: ['type'], where: { cafeId: access.cafeId, branchId: { in: ids }, resolvedAt: null }, _count: { _all: true } }),
    ]);
    return { data, counts: Object.fromEntries(active.map((g) => [g.type, g._count._all])) };
  }
  async acknowledgeAlert(access: Access, id: string, done: boolean) {
    const alert = await this.base.repo.db.inventoryAlert.findFirst({ where: { id, cafeId: access.cafeId } });
    if (!alert) throw new NotFoundException();
    return this.base.repo.db.inventoryAlert.update({ where: { id }, data: done ? { acknowledgedAt: new Date(), acknowledgedBy: access.userId } : { acknowledgedAt: null, acknowledgedBy: null } });
  }
  async reports(access: Access, q: Query) {
    const range = dateRange(q.dateFrom as string | undefined, q.dateTo as string | undefined);
    const hasRange = Object.keys(range).length > 0;
    const ids = q.branchId ? [String(q.branchId)] : (await this.base.allowedBranches(this.base.repo.db as unknown as Tx, access)).map((b) => b.id);
    if (q.branchId) await this.base.branch(access, String(q.branchId));
    const base = { cafeId: access.cafeId, branchId: { in: ids } };
    const [balances, consumption, waste, received, recipeCosts] = await Promise.all([
      this.base.repo.db.stockBalance.findMany({ where: base, include: { ingredient: { select: { name: true, baseUnit: true } }, branch: { select: { name: true } } } }),
      this.base.repo.db.ingredientConsumption.findMany({ where: { cafeId: access.cafeId, consumption: { branchId: { in: ids }, ...(hasRange && { consumedAt: range }) } }, include: { ingredient: { select: { name: true } }, consumption: { select: { productId: true, productNameSnapshot: true, branchId: true, recipeVersion: true, consumedAt: true } } }, take: 20000, orderBy: { consumption: { consumedAt: 'desc' } } }),
      this.base.repo.db.wasteRecord.findMany({ where: { ...base, ...(hasRange && { createdAt: range }) }, include: { ingredient: { select: { name: true } }, branch: { select: { name: true } } }, take: 20000 }),
      this.base.repo.db.purchaseReceiptLine.findMany({ where: { cafeId: access.cafeId, receipt: { branchId: { in: ids }, ...(hasRange && { receivedAt: range }) } }, include: { receipt: { select: { supplierId: true, supplier: { select: { name: true } }, receivedAt: true } }, ingredient: { select: { name: true } } }, take: 20000 }),
      this.base.repo.db.recipe.findMany({ where: { cafeId: access.cafeId, active: true }, include: { product: { select: { name: true, basePrice: true, currency: true } }, variant: { select: { name: true, price: true } }, lines: { include: { ingredient: { select: { name: true, baseUnit: true } } } } } }),
    ]);
    const sumMap = (keyFn: (x: (typeof consumption)[number]) => string, valueFn: (x: (typeof consumption)[number]) => Decimal) => {
      const m = new Map<string, Decimal>();
      for (const c of consumption) { const k = keyFn(c); m.set(k, (m.get(k) ?? new Decimal(0)).add(valueFn(c))); }
      return [...m.entries()].map(([name, qty]) => ({ name, quantity: qty.toDecimalPlaces(4).toString() })).sort((a, b) => Number(b.quantity) - Number(a.quantity));
    };
    const wasteByIngredient = new Map<string, { quantity: Decimal; count: number }>();
    const wasteByReason = new Map<string, { quantity: Decimal; count: number }>();
    for (const w of waste) {
      const i = wasteByIngredient.get(w.ingredient.name) ?? { quantity: new Decimal(0), count: 0 }; i.quantity = i.quantity.add(w.baseQuantity.toString()); i.count++; wasteByIngredient.set(w.ingredient.name, i);
      const r = wasteByReason.get(w.reason) ?? { quantity: new Decimal(0), count: 0 }; r.quantity = r.quantity.add(w.baseQuantity.toString()); r.count++; wasteByReason.set(w.reason, r);
    }
    const supplier = new Map<string, { name: string; lines: number; value: Decimal }>();
    for (const r of received) {
      const s = supplier.get(r.receipt.supplierId) ?? { name: r.receipt.supplier.name, lines: 0, value: new Decimal(0) };
      s.lines++; s.value = s.value.add(new Decimal(r.baseQuantity.toString()).mul(r.baseUnitCost.toString())); supplier.set(r.receipt.supplierId, s);
    }
    const branches = await this.base.repo.db.branch.findMany({ where: { cafeId: access.cafeId, id: { in: ids } }, select: { id: true, name: true } });
    const valuation = branches.map((b) => {
      const rows = balances.filter((r) => r.branchId === b.id);
      const costKnown = rows.filter((r) => !new Decimal(r.avgCost.toString()).isZero() && !new Decimal(r.quantity.toString()).isZero());
      return { branchId: b.id, name: b.name, ingredients: rows.length, quantity: rows.reduce((s, r) => s.add(r.quantity.toString()), new Decimal(0)).toString(), value: rows.reduce((s, r) => s.add(new Decimal(r.avgCost.toString()).mul(r.quantity.toString())), new Decimal(0)).toDecimalPlaces(2).toString(), costCoverage: rows.length ? Math.round((costKnown.length / rows.length) * 100) : 100 };
    });
    return {
      generatedAt: new Date().toISOString(), branchIds: ids, dateFrom: q.dateFrom ?? null, dateTo: q.dateTo ?? null,
      stockByBranch: balances.map((r) => ({ branch: r.branch.name, ingredient: r.ingredient.name, unit: r.ingredient.baseUnit, quantity: r.quantity.toString(), inTransit: r.inTransit.toString(), avgCost: r.avgCost.toString() })),
      valuation,
      consumptionByIngredient: sumMap((c) => c.ingredient.name, (c) => new Decimal(c.quantity.toString())),
      consumptionByProduct: sumMap((c) => c.consumption.productNameSnapshot, (c) => new Decimal(c.quantity.toString())),
      consumptionByBranch: sumMap((c) => branches.find((b) => b.id === c.consumption.branchId)?.name ?? c.consumption.branchId, (c) => new Decimal(c.quantity.toString())),
      consumptionValue: consumption.reduce((s, c) => s.add(c.totalCost.toString()), new Decimal(0)).toDecimalPlaces(2).toString(),
      wasteByIngredient: [...wasteByIngredient.entries()].map(([name, v]) => ({ name, quantity: v.quantity.toString(), count: v.count })),
      wasteByReason: [...wasteByReason.entries()].map(([name, v]) => ({ name, quantity: v.quantity.toString(), count: v.count })),
      purchaseBySupplier: [...supplier.values()].map((s) => ({ name: s.name, lines: s.lines, value: s.value.toDecimalPlaces(2).toString() })),
      recipeCosts: recipeCosts.map((r) => {
        const cost = r.lines.reduce((s, l) => s.add(new Decimal(l.quantity.toString()).mul(l.unitCost.toString())), new Decimal(0)).toDecimalPlaces(2);
        const price = new Decimal(String(r.variant?.price ?? r.product.basePrice));
        return { id: r.id, product: r.product.name, variant: r.variant?.name ?? null, version: r.version, cost: cost.toString(), price: price.toString(), currency: r.product.currency, estimatedMargin: !price.isZero() ? cost.div(price).mul(100).toDecimalPlaces(1).toString() : null, lines: r.lines.length };
      }),
      notes: ['ارزش موجودی بر پایه میانگین بهای ثبت‌شده است و برای مواد بدون بهای خرید کامل نیست.', 'مصرف و ضایعات فقط شامل رکوردهای ثبت‌شده است؛ دستور پخت محصولات بدون دستور در این گزارش محاسبه نمی‌شود.'],
    };
  }
}
