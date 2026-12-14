import { randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type InventoryUnit, type MovementType } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { PrismaService } from '../prisma/prisma.service';

import { Q4, fmtQ, convert } from './units';

export const PAGE = { page: 1, limit: 25 };
export function meta(page: number, limit: number, total: number) {
  return { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}
export function endOfDay(value: string) {
  const d = new Date(value + 'T23:59:59.999Z');
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw new BadRequestException('DATE_INVALID');
  return d;
}
export function startOfDay(value: string) {
  const d = new Date(value + 'T00:00:00.000Z');
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw new BadRequestException('DATE_INVALID');
  return d;
}
export function dateRange(from?: string, to?: string) {
  if (from && to && from > to) throw new BadRequestException('DATE_RANGE');
  return {
    ...(from && { gte: startOfDay(from) }),
    ...(to && { lte: endOfDay(to) }),
  };
}
export function textSearch(q?: string) {
  return q?.trim().replace(/[\\%_]/g, '\\$&');
}
export type Tx = Prisma.TransactionClient;
export type Policy = 'BLOCK' | 'ALLOW' | 'MANAGER_OVERRIDE';

export async function lockBranch(tx: Tx, cafeId: string, branchId: string) {
  const rows = await tx.$queryRaw<{ id: string; currency: string }[]>`
    SELECT id, currency FROM "Branch" WHERE id=${branchId} AND "cafeId"=${cafeId} AND "isActive" FOR UPDATE`;
  if (!rows.length) throw new NotFoundException('BRANCH_NOT_FOUND');
  return rows[0];
}
export async function assertBranch(tx: Tx, cafeId: string, branchId: string, lock = false) {
  if (lock) return lockBranch(tx, cafeId, branchId);
  const b = await tx.branch.findFirst({ where: { id: branchId, cafeId, isActive: true }, select: { id: true, currency: true } });
  if (!b) throw new NotFoundException('BRANCH_NOT_FOUND');
  return b;
}
export async function settingsFor(tx: Tx, cafeId: string) {
  return (
    (await tx.inventorySettings.findUnique({ where: { cafeId } })) ?? {
      cafeId,
      negativeStockPolicy: 'BLOCK' as Policy,
      expiryAlertDays: 3,
    }
  );
}
export async function nextNumber(tx: Tx, cafeId: string, kind: string, prefix: string) {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "Sequence" ("cafeId", kind, value) VALUES (${cafeId}, ${kind}, 1)
    ON CONFLICT ("cafeId", kind) DO UPDATE SET value = "Sequence".value + 1 RETURNING value`;
  return `${prefix}-${String(rows[0].value).padStart(5, '0')}`;
}
export async function lockIngredient(tx: Tx, cafeId: string, id: string) {
  const rows = await tx.$queryRaw<{ id: string; baseUnit: InventoryUnit; name: string; minStock: Decimal; preferredStock: Decimal; archivedAt: Date | null; isActive: boolean }[]>`
    SELECT id, "baseUnit", name, "minStock", "preferredStock", "archivedAt", "isActive" FROM "Ingredient"
    WHERE id=${id} AND "cafeId"=${cafeId} FOR UPDATE`;
  if (!rows.length) throw new NotFoundException('INGREDIENT_NOT_FOUND');
  return rows[0];
}
export interface MovementInput {
  cafeId: string;
  branchId: string;
  ingredientId: string;
  type: MovementType;
  baseQuantity: Decimal;
  unitCost?: Decimal | null;
  referenceType?: string;
  referenceId?: string;
  idempotencyKey?: string;
  userId: string;
  note?: string;
  allowNegative?: boolean;
  role?: string;
  reversalOfId?: string;
}
/**
 * Append-only ledger posting. Callers hold the branch lock and must lock ingredients in ascending ID order.
 * Balance, weighted-average cost and movement commit together or not at all.
 */
export async function postMovement(tx: Tx, input: MovementInput) {
  const { cafeId, branchId, ingredientId, type } = input;
  const qty = Q4(input.baseQuantity);
  if (qty.isZero()) throw new BadRequestException('QUANTITY_INVALID');
  if (input.idempotencyKey) {
    const prior = await tx.stockMovement.findUnique({ where: { cafeId_idempotencyKey: { cafeId, idempotencyKey: input.idempotencyKey } } });
    if (prior) return { movement: prior, duplicate: true };
  }
  await tx.stockBalance.upsert({
    where: { cafeId_branchId_ingredientId: { cafeId, branchId, ingredientId } },
    update: {},
    create: { cafeId, branchId, ingredientId },
  });
  const rows = await tx.$queryRaw<{ id: string; quantity: Decimal; avgCost: Decimal; inTransit: Decimal }[]>`
    SELECT id, quantity, "avgCost", "inTransit" FROM "StockBalance"
    WHERE "cafeId"=${cafeId} AND "branchId"=${branchId} AND "ingredientId"=${ingredientId} FOR UPDATE`;
  const bal = rows[0];
  const before = new Decimal(bal.quantity.toString());
  const after = before.add(qty);
  if (after.isNegative()) {
    const settings = await settingsFor(tx, cafeId);
    const manager = input.role === 'CAFE_OWNER' || input.role === 'CAFE_MANAGER';
    const permitted =
      settings.negativeStockPolicy === 'ALLOW' ||
      (settings.negativeStockPolicy === 'MANAGER_OVERRIDE' && manager && input.allowNegative === true) ||
      settings.negativeStockPolicy === 'MANAGER_OVERRIDE' && input.role === 'SYSTEM';
    if (!permitted) throw new ConflictException({ code: 'NEGATIVE_STOCK', message: 'NEGATIVE_STOCK' });
  }
  let avg = new Decimal(bal.avgCost.toString());
  const cost = input.unitCost != null ? Q4(input.unitCost) : null;
  if (qty.gt(0) && cost && after.gt(0)) {
    avg = before.gt(0) ? before.mul(avg).add(qty.mul(cost)).div(after) : cost;
  }
  avg = Q4(avg);
  await tx.stockBalance.update({
    where: { id: bal.id },
    data: { quantity: fmtQ(after), avgCost: fmtQ(avg), lastMovementAt: new Date() },
  });
  const totalCost = cost ? Q4(qty.abs().mul(cost)) : null;
  const movement = await tx.stockMovement.create({
    data: {
      cafeId,
      branchId,
      ingredientId,
      type,
      quantity: fmtQ(qty),
      balanceAfter: fmtQ(after),
      unitCost: cost ? fmtQ(cost) : null,
      totalCost: totalCost ? fmtQ(totalCost) : null,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      idempotencyKey: input.idempotencyKey,
      reversalOfId: input.reversalOfId,
      userId: input.userId,
      note: input.note ?? '',
    },
  });
  return { movement, duplicate: false };
}
export function reqHash(operation: string, body: unknown) {
  return { operation, body };
}
export async function idempotent<T extends { requestId: string }>(
  tx: Tx,
  cafeId: string,
  input: T,
  operation: string,
  run: () => Promise<string>,
): Promise<{ id: string; replay: boolean }> {
  const hash = JSON.stringify(input);
  const existing = await tx.inventoryOperation.findUnique({
    where: { cafeId_requestId: { cafeId, requestId: input.requestId } },
  });
  if (existing) {
    if (existing.requestHash !== hash || existing.operation !== operation) throw new ConflictException('REQUEST_REUSED');
    return { id: existing.resultId, replay: true };
  }
  const id = await run();
  await tx.inventoryOperation.create({
    data: { cafeId, requestId: input.requestId, operation, requestHash: hash, resultId: id },
  });
  return { id, replay: false };
}
export function slimDecimal<T>(value: T): unknown {
  if (value instanceof Decimal) return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(slimDecimal);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, slimDecimal(v)]));
  }
  return value;
}
export function randomCode() {
  return randomUUID().slice(0, 8);
}
export function positive(value: string, code = 'QUANTITY_INVALID') {
  const n = Q4(value);
  if (!n.gt(0)) throw new BadRequestException(code);
  return n;
}
export function toBase(qty: string, unit: InventoryUnit, baseUnit: InventoryUnit) {
  return { quantity: positive(qty), unit, baseQuantity: convert(qty, unit, baseUnit) };
}
@Injectable()
export class InventoryRepository {
  constructor(readonly db: PrismaService) {}
  /** Uses the request-scoped client (PrismaService extends PrismaClient) or a test repository instance. */
  async tx<T>(fn: (tx: Tx) => Promise<T>, timeout = 15000) {
    const client: PrismaService = typeof this.db?.$transaction === 'function' ? this.db : Object.getPrototypeOf(this.db);
    try {
      return await client.$transaction(fn, { timeout, maxWait: 10000 });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === 'P2002') throw new ConflictException('DUPLICATE');
        if (e.code === 'P2025') throw new NotFoundException('NOT_FOUND');
        if (e.code === 'P2003') throw new BadRequestException('REFERENCE_INVALID');
      }
      throw e;
    }
  }
}
