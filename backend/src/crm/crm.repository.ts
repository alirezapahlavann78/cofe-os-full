import type { SegmentCondition, SegmentGroup } from '@cafe/contracts';
import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { dec, money, type Tx } from '../finance/finance.repository';

export interface CurrentTier {
  tierId: string;
  name: string;
  validUntil: Date | null;
  reason: string;
}

/**
 * Current tier per customer = the newest history row that has not expired and is not
 * a clear-to-none row. Rows are append-only; nothing here writes.
 */
export async function currentTiers(
  tx: Tx,
  cafeId: string,
  customerIds?: string[],
): Promise<Map<string, CurrentTier | null>> {
  const now = new Date();
  const rows = await tx.customerTierHistory.findMany({
    where: { cafeId, ...(customerIds ? { customerId: { in: customerIds } } : {}) },
    orderBy: { createdAt: 'desc' },
    select: {
      customerId: true,
      toTierId: true,
      validUntil: true,
      reason: true,
      toTier: { select: { id: true, name: true } },
    },
  });
  const map = new Map<string, CurrentTier | null>();
  if (customerIds) for (const id of customerIds) map.set(id, null);
  const seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.customerId)) continue; // newest valid row already chosen
    if (r.validUntil && r.validUntil <= now) continue; // expired — an older row may still be valid
    seen.add(r.customerId);
    if (!r.toTierId || !r.toTier) {
      map.set(r.customerId, null); // explicit clear-to-none
      continue;
    }
    map.set(r.customerId, { tierId: r.toTier.id, name: r.toTier.name, validUntil: r.validUntil, reason: r.reason });
  }
  return map;
}

export { dec, money };
export { meta } from '../finance/finance.repository';

/**
 * Idempotency for CRM writes: identical replay returns the stored result, a different
 * body under the same requestId is rejected. Mirrors the finance helper against the
 * CrmOperation ledger, with its own SAVEPOINT so a lost unique race stays contained.
 */
export async function idempotentCrm<T extends { requestId: string }>(
  tx: Tx,
  cafeId: string,
  input: T,
  operation: string,
  run: () => Promise<string>,
): Promise<{ id: string; replay: boolean }> {
  const hash = JSON.stringify(input);
  const existing = await tx.crmOperation.findUnique({
    where: { cafeId_requestId: { cafeId, requestId: input.requestId } },
  });
  if (existing) {
    if (existing.requestHash !== hash || existing.operation !== operation) throw new ConflictException('REQUEST_REUSED');
    return { id: existing.resultId, replay: true };
  }
  await tx.$executeRaw`SAVEPOINT crm_op`;
  let id: string;
  try {
    id = await run();
    await tx.crmOperation.create({
      data: { cafeId, requestId: input.requestId, operation, requestHash: hash, resultId: id },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT crm_op`;
      const winner = await tx.crmOperation.findUnique({
        where: { cafeId_requestId: { cafeId, requestId: input.requestId } },
      });
      if (winner && winner.requestHash === hash && winner.operation === operation) {
        return { id: winner.resultId, replay: true };
      }
      throw new ConflictException('REQUEST_REUSED');
    }
    throw e;
  }
  await tx.$executeRaw`RELEASE SAVEPOINT crm_op`;
  return { id, replay: false };
}

/** Contain a duplicate-ledger race (unique cafeId+paymentId+type) without killing the outer tx. */
export async function savepoint<T>(tx: Tx, run: () => Promise<T>): Promise<T | null> {
  await tx.$executeRaw`SAVEPOINT crm_inner`;
  try {
    const result = await run();
    await tx.$executeRaw`RELEASE SAVEPOINT crm_inner`;
    return result;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT crm_inner`;
      return null;
    }
    throw e;
  }
}

export interface AccountRow {
  id: string;
  cafeId: string;
  customerId: string;
  balance: number;
  earnedTotal: number;
  redeemedTotal: number;
  expiredTotal: number;
  reversedTotal: number;
}

/**
 * Create the account on demand and row-lock it; every point operation on a customer
 * serializes here, which is what keeps concurrent earns/redemptions consistent.
 */
export async function lockAccount(tx: Tx, cafeId: string, customerId: string): Promise<AccountRow> {
  const existing = await tx.loyaltyAccount.findUnique({
    where: { customerId_cafeId: { customerId, cafeId } },
    select: { id: true },
  });
  if (!existing) {
    await savepoint(tx, () => tx.loyaltyAccount.create({ data: { cafeId, customerId }, select: { id: true } }));
  }
  const rows = await tx.$queryRaw<
    AccountRow[]
  >`SELECT id, "cafeId", "customerId", balance, "earnedTotal", "redeemedTotal", "expiredTotal", "reversedTotal"
    FROM "LoyaltyAccount" WHERE "customerId" = ${customerId} AND "cafeId" = ${cafeId} FOR UPDATE`;
  const account = rows[0];
  if (!account) throw new ConflictException('ACCOUNT_NOT_READY');
  return account;
}

export interface LedgerInput {
  cafeId: string;
  customerId: string;
  type: 'EARN' | 'REDEEM' | 'EXPIRE' | 'ADJUST' | 'REVERSE';
  /** Signed: EARN/positive ADJUST > 0, REDEEM/EXPIRE/negative ADJUST/REVERSE < 0. */
  points: number;
  reason?: string;
  paymentId?: string | null;
  refundId?: string | null;
  orderId?: string | null;
  redemptionId?: string | null;
  sourceLedgerId?: string | null;
  availableAt?: Date;
  expiresAt?: Date | null;
  actorId?: string | null;
  requestId?: string | null;
}

/**
 * Append one immutable ledger entry and move the account counters in the same tx.
 * The account must already be locked. Negative resulting balances are refused here
 * and again by the database trigger.
 */
export async function postLedger(
  tx: Tx,
  account: AccountRow,
  entry: LedgerInput,
): Promise<{ id: string; balanceAfter: number }> {
  const balanceAfter = account.balance + entry.points;
  if (balanceAfter < 0) throw new ConflictException('POINTS_INSUFFICIENT');
  const row = await tx.loyaltyLedger.create({
    data: {
      cafeId: entry.cafeId,
      customerId: entry.customerId,
      accountId: account.id,
      type: entry.type,
      points: entry.points,
      balanceAfter,
      reason: entry.reason ?? '',
      paymentId: entry.paymentId ?? null,
      refundId: entry.refundId ?? null,
      orderId: entry.orderId ?? null,
      redemptionId: entry.redemptionId ?? null,
      sourceLedgerId: entry.sourceLedgerId ?? null,
      availableAt: entry.availableAt ?? new Date(),
      expiresAt: entry.expiresAt ?? null,
      actorId: entry.actorId ?? null,
      requestId: entry.requestId ?? null,
    },
  });
  const data: Record<string, number> = { balance: balanceAfter };
  if (entry.type === 'EARN') data.earnedTotal = account.earnedTotal + entry.points;
  if (entry.type === 'REDEEM') data.redeemedTotal = account.redeemedTotal + Math.abs(entry.points);
  if (entry.type === 'EXPIRE') data.expiredTotal = account.expiredTotal + Math.abs(entry.points);
  if (entry.type === 'REVERSE') data.reversedTotal = account.reversedTotal + Math.abs(entry.points);
  await tx.loyaltyAccount.update({ where: { id: account.id }, data });
  account.balance = balanceAfter;
  if (entry.type === 'EARN') account.earnedTotal += entry.points;
  if (entry.type === 'REDEEM') account.redeemedTotal += Math.abs(entry.points);
  if (entry.type === 'EXPIRE') account.expiredTotal += Math.abs(entry.points);
  if (entry.type === 'REVERSE') account.reversedTotal += Math.abs(entry.points);
  return { id: row.id, balanceAfter };
}

/** Pending points: earned but not yet available (availableAt in the future). */
export async function pendingPoints(tx: Tx, account: AccountRow): Promise<number> {
  const rows = await tx.loyaltyLedger.aggregate({
    where: { accountId: account.id, points: { gt: 0 }, availableAt: { gt: new Date() } },
    _sum: { points: true },
  });
  return rows._sum.points ?? 0;
}

/** Remaining un-consumed points of one positive entry (negative children spent it). */
function remainingOf(points: number, consumed: number): number {
  return points + consumed; // children carry negative points
}

export interface ConsumeSlice {
  sourceId: string;
  portion: number;
}

/**
 * Allocate `want` points FIFO across spendable entries: positive, already available,
 * not yet expired. Per-entry remaining is reduced only by negative children, so a
 * redeemed or expired entry can never be spent twice.
 */
export async function fifoConsume(tx: Tx, account: AccountRow, want: number): Promise<ConsumeSlice[]> {
  if (want <= 0) return [];
  const now = new Date();
  const entries = await tx.loyaltyLedger.findMany({
    where: {
      accountId: account.id,
      points: { gt: 0 },
      availableAt: { lte: now },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    orderBy: [{ availableAt: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, points: true },
  });
  if (!entries.length) throw new ConflictException('POINTS_INSUFFICIENT');
  const consumedRows = await tx.loyaltyLedger.groupBy({
    by: ['sourceLedgerId'],
    where: { sourceLedgerId: { in: entries.map((e) => e.id) }, points: { lt: 0 } },
    _sum: { points: true },
  });
  const consumed = new Map(consumedRows.map((r) => [r.sourceLedgerId, r._sum.points ?? 0]));
  let left = want;
  const slices: ConsumeSlice[] = [];
  for (const entry of entries) {
    if (left <= 0) break;
    const remaining = remainingOf(entry.points, consumed.get(entry.id) ?? 0);
    if (remaining <= 0) continue;
    const portion = Math.min(remaining, left);
    slices.push({ sourceId: entry.id, portion });
    left -= portion;
  }
  if (left > 0) throw new ConflictException('POINTS_INSUFFICIENT');
  return slices;
}

/** Spendable balance excluding pending points (expiry is applied by the expire pass). */
export async function availablePoints(tx: Tx, account: AccountRow): Promise<number> {
  return account.balance - (await pendingPoints(tx, account));
}

/* ── Customer statistics (real order aggregates, never hardcoded) ─────────── */

export interface CustomerStatRow {
  orderCount: number;
  totalSpend: string;
  lastOrderAt: Date | null;
}

const NON_SALES_STATUSES = ['CANCELLED', 'REJECTED'] as const;

/** Lifetime order aggregates per customer from the Order table (cancelled orders excluded). */
export async function orderStatsByCustomer(
  tx: Tx,
  cafeId: string,
  customerIds?: string[],
): Promise<Map<string, CustomerStatRow>> {
  const rows = await tx.order.groupBy({
    by: ['customerId'],
    where: {
      cafeId,
      customerId: customerIds ? { in: customerIds } : { not: null },
      deletedAt: null,
      status: { notIn: [...NON_SALES_STATUSES] },
    },
    _count: { _all: true },
    _sum: { total: true },
    _max: { createdAt: true },
  });
  const map = new Map<string, CustomerStatRow>();
  for (const r of rows) {
    if (!r.customerId) continue;
    map.set(r.customerId, {
      orderCount: r._count._all,
      totalSpend: money(r._sum.total ?? 0).toFixed(2),
      lastOrderAt: r._max.createdAt ?? null,
    });
  }
  return map;
}

/* ── Expiry and tier qualification (called under the account lock) ────────── */

/**
 * Expire every spendable-but-expired entry of one account: each entry loses only
 * its un-consumed remainder, posted as an EXPIRE child so the ledger stays
 * append-only. Safe to call repeatedly — a fully consumed entry yields nothing.
 */
export async function expireAccount(tx: Tx, account: AccountRow): Promise<number> {
  const now = new Date();
  const expired = await tx.loyaltyLedger.findMany({
    where: {
      accountId: account.id,
      type: { in: ['EARN', 'ADJUST'] },
      points: { gt: 0 },
      availableAt: { lte: now },
      expiresAt: { lte: now },
    },
    select: { id: true, points: true },
  });
  if (!expired.length) return 0;
  const consumedRows = await tx.loyaltyLedger.groupBy({
    by: ['sourceLedgerId'],
    where: { sourceLedgerId: { in: expired.map((e) => e.id) }, points: { lt: 0 } },
    _sum: { points: true },
  });
  const consumed = new Map(consumedRows.map((r) => [r.sourceLedgerId, r._sum.points ?? 0]));
  let total = 0;
  for (const entry of expired) {
    const remaining = entry.points + (consumed.get(entry.id) ?? 0);
    if (remaining <= 0) continue;
    await postLedger(tx, account, {
      cafeId: account.cafeId,
      customerId: account.customerId,
      type: 'EXPIRE',
      points: -remaining,
      reason: 'expired points',
      sourceLedgerId: entry.id,
    });
    total += remaining;
  }
  return total;
}

/**
 * Automatic tier qualification from real lifetime statistics: the highest active tier
 * (ascending sortOrder) whose minimum spend AND order count are both met. Writes an
 * AUTO history row only when the tier actually changes; a clear-to-none row is used
 * when nothing qualifies anymore.
 */
export async function qualifyTier(tx: Tx, cafeId: string, customerId: string, actorId: string | null): Promise<void> {
  const tiers = await tx.membershipTier.findMany({
    where: { cafeId, isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
  const stat = (await orderStatsByCustomer(tx, cafeId, [customerId])).get(customerId) ?? {
    orderCount: 0,
    totalSpend: '0.00',
    lastOrderAt: null,
  };
  const spend = money(stat.totalSpend);
  let desired: { id: string; validityDays: number } | null = null;
  for (const tier of tiers) {
    if (spend.gte(money(tier.minSpend)) && stat.orderCount >= tier.minOrders) desired = tier;
  }
  const current = (await currentTiers(tx, cafeId, [customerId])).get(customerId) ?? null;
  if ((current?.tierId ?? null) === (desired?.id ?? null)) return;
  await tx.customerTierHistory.create({
    data: {
      cafeId,
      customerId,
      fromTierId: current?.tierId ?? null,
      toTierId: desired?.id ?? null,
      reason: 'AUTO',
      actorId,
      validUntil:
        desired && desired.validityDays > 0
          ? new Date(Date.now() + desired.validityDays * 86400000)
          : null,
    },
  });
}

/* ── Segment evaluation (condition tree over DB-derived rows) ─────────────── */

export interface CustomerEvalRow {
  customerId: string;
  status: string;
  tags: string[];
  createdDays: number;
  totalOrders: number;
  totalSpend: string;
  /** Days since the last order; a large sentinel when the customer never ordered. */
  lastOrderDays: number;
  avgOrderValue: string;
  tier: string | null;
  points: number;
}

const MONEY_FIELDS = new Set(['totalSpend', 'avgOrderValue']);

function isGroup(c: SegmentGroup | SegmentCondition): c is SegmentGroup {
  return typeof (c as SegmentGroup).op === 'string' && Array.isArray((c as SegmentGroup).conditions);
}

function compare(rowValue: unknown, op: string, value: string | number | string[]): boolean {
  switch (op) {
    case 'contains':
      return Array.isArray(rowValue) ? rowValue.includes(String(value)) : String(rowValue ?? '').includes(String(value));
    case 'not_contains':
      return Array.isArray(rowValue) ? !rowValue.includes(String(value)) : !String(rowValue ?? '').includes(String(value));
    case 'in':
      return Array.isArray(value) ? value.map(String).includes(String(rowValue)) : String(value) === String(rowValue);
    case 'eq':
      if (Array.isArray(rowValue)) return rowValue.includes(String(value));
      return String(rowValue ?? '') === String(value);
    case 'neq':
      if (Array.isArray(rowValue)) return !rowValue.includes(String(value));
      return String(rowValue ?? '') !== String(value);
    default:
      return false;
  }
}

/**
 * Evaluate one condition against a row. Money fields compare as Decimals so no
 * authoritative figure ever goes through a float.
 */
function evalCondition(cond: SegmentCondition, row: CustomerEvalRow): boolean {
  const rowValue = (row as unknown as Record<string, unknown>)[cond.field];
  if (rowValue === undefined || rowValue === null) return false;
  if (cond.op === 'gte' || cond.op === 'lte') {
    const a = MONEY_FIELDS.has(cond.field) ? dec(rowValue as string) : dec(Number(rowValue));
    const b = MONEY_FIELDS.has(cond.field) ? dec(cond.value as string) : dec(Number(cond.value));
    const cmp = a.comparedTo(b);
    if (cmp === null) return false;
    return cond.op === 'gte' ? cmp >= 0 : cmp <= 0;
  }
  return compare(rowValue, cond.op, cond.value ?? '');
}

/** Recursive AND/OR group evaluation. An empty group matches everyone. */
export function evalSegment(group: SegmentGroup, row: CustomerEvalRow): boolean {
  if (!group || !Array.isArray(group.conditions) || group.conditions.length === 0) return true;
  const results = group.conditions.map((c) => (isGroup(c) ? evalSegment(c, row) : evalCondition(c, row)));
  return group.op === 'OR' ? results.some(Boolean) : results.every(Boolean);
}

/** Depth/size guard for stored condition trees. */
export function validateSegmentTree(group: unknown, depth = 0): asserts group is SegmentGroup {
  if (depth > 4) throw new ConflictException('SEGMENT_TOO_DEEP');
  if (!group || typeof group !== 'object') throw new ConflictException('SEGMENT_INVALID');
  const g = group as SegmentGroup;
  if (g.op !== 'AND' && g.op !== 'OR') throw new ConflictException('SEGMENT_INVALID');
  if (!Array.isArray(g.conditions) || g.conditions.length > 20) throw new ConflictException('SEGMENT_INVALID');
  for (const c of g.conditions) {
    if (c && typeof c === 'object' && 'field' in c) {
      const cond = c as SegmentCondition;
      if (typeof cond.field !== 'string' || typeof cond.op !== 'string') throw new ConflictException('SEGMENT_INVALID');
      if (cond.value === undefined) throw new ConflictException('SEGMENT_INVALID');
    } else {
      validateSegmentTree(c, depth + 1);
    }
  }
}
