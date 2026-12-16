import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { midnight } from '../orders/operational-day';
import { PrismaService } from '../prisma/prisma.service';

/** Shared data access for finance services: plain queries plus one helper for transactions. */
@Injectable()
export class FinanceRepository {
  constructor(readonly db: PrismaService) {}
  async tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.$transaction(fn);
  }
}

export type Tx = Prisma.TransactionClient;
export type Db = PrismaService;

export const PAGE = { page: 1, limit: 25 };
export function meta(page: number, limit: number, total: number) {
  return { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

const { ROUND_HALF_UP } = Decimal;

/** All authoritative money is Decimal with 2 fractional digits, half-up — never binary floats. */
export function money(value: Decimal.Value): Decimal {
  // String-coerce: query aggregates arrive as wasm-runtime Decimal instances while this module
  // uses the library Decimal class — cross-instance construction throws "Invalid argument".
  return new Decimal(String(value)).toDecimalPlaces(2, ROUND_HALF_UP);
}

export function dec(value: unknown): Decimal {
  return new Decimal(String(value ?? 0));
}

/** Half-up division for report ratios (average order value, margins). */
export function div2(a: Decimal.Value, b: Decimal.Value): Decimal {
  const denominator = new Decimal(String(b));
  if (denominator.isZero()) return new Decimal(0);
  return new Decimal(String(a)).div(denominator).toDecimalPlaces(2, ROUND_HALF_UP);
}

/** Inclusive start, exclusive end of an operational day (Asia/Tehran), matching order dashboards. */
export function dayBounds(day: string): { from: Date; to: Date } {
  return { from: midnight(day), to: midnight(day, 1) };
}

export function rangeBounds(dateFrom: string, dateTo: string): { from: Date; to: Date } {
  return { from: midnight(dateFrom), to: midnight(dateTo, 1) };
}

/**
 * requestId idempotency with the same semantics as the inventory ledger: an identical replay
 * returns the stored result, a different body or operation under the same id is rejected.
 */
export async function idempotent<T extends { requestId: string }>(
  tx: Tx,
  cafeId: string,
  input: T,
  operation: string,
  run: () => Promise<string>,
): Promise<{ id: string; replay: boolean }> {
  const hash = JSON.stringify(input);
  const existing = await tx.financeOperation.findUnique({
    where: { cafeId_requestId: { cafeId, requestId: input.requestId } },
  });
  if (existing) {
    if (existing.requestHash !== hash || existing.operation !== operation) {
      throw new ConflictException('REQUEST_REUSED');
    }
    return { id: existing.resultId, replay: true };
  }
  // PG aborts a transaction on any error unless the error is contained to a savepoint. The
  // unique [cafeId, requestId] insert below can lose a race; without ROLLBACK TO SAVEPOINT the
  // replay read afterwards would hit "current transaction is aborted" (25P02) and surface as 500.
  await tx.$executeRaw`SAVEPOINT finance_op`;
  let id: string;
  try {
    id = await run();
    await tx.financeOperation.create({
      data: { cafeId, requestId: input.requestId, operation, requestHash: hash, resultId: id },
    });
  } catch (e) {
    // Two identical requests raced past the read: the unique [cafeId, requestId] index decides.
    // Rolling back to the savepoint also undoes this loser's side effects (e.g. its Payment row).
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT finance_op`;
      const winner = await tx.financeOperation.findUnique({
        where: { cafeId_requestId: { cafeId, requestId: input.requestId } },
      });
      if (winner && winner.requestHash === hash && winner.operation === operation) {
        return { id: winner.resultId, replay: true };
      }
      throw new ConflictException('REQUEST_REUSED');
    }
    throw e;
  }
  await tx.$executeRaw`RELEASE SAVEPOINT finance_op`;
  return { id, replay: false };
}

export interface AuditEntry {
  cafeId: string;
  branchId?: string | null;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  requestId?: string;
}

/** Append-only audit trail; values are snapshots, history rows are never rewritten. */
export async function audit(tx: Tx, entry: AuditEntry) {
  await tx.auditLog.create({
    data: {
      cafeId: entry.cafeId,
      branchId: entry.branchId ?? null,
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      before: (entry.before ?? undefined) as Prisma.InputJsonValue | undefined,
      after: (entry.after ?? undefined) as Prisma.InputJsonValue | undefined,
      requestId: entry.requestId,
    },
  });
}

export interface LockedOrder {
  id: string;
  cafeId: string;
  branchId: string | null;
  currency: string;
  total: Decimal;
  paymentStatus: string;
  paidAmount: Decimal;
  refundedAmount: Decimal;
}

/** Row-lock the order so concurrent payments, refunds and state recomputes serialize per order. */
export async function lockOrder(tx: Tx, cafeId: string, orderId: string): Promise<LockedOrder> {
  const rows = await tx.$queryRaw<
    {
      id: string;
      cafeId: string;
      branchId: string | null;
      currency: string;
      total: Decimal;
      paymentStatus: string;
      paidAmount: Decimal;
      refundedAmount: Decimal;
    }[]
  >`
    SELECT id, "cafeId", "branchId", currency, total, "paymentStatus", "paidAmount", "refundedAmount"
    FROM "Order" WHERE "id" = ${orderId} AND "cafeId" = ${cafeId} AND "deletedAt" IS NULL FOR UPDATE`;
  const row = rows[0];
  if (!row) throw new NotFoundException('ORDER_NOT_FOUND');
  return {
    ...row,
    total: dec(row.total),
    paidAmount: dec(row.paidAmount),
    refundedAmount: dec(row.refundedAmount),
  };
}

const RECEIVED_STATUSES = ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] as const;

export interface PaymentState {
  paymentStatus: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
  paidAmount: Decimal;
  refundedAmount: Decimal;
  outstanding: Decimal;
}

/**
 * Recompute the denormalized payment state from immutable payment and refund records while the
 * order row is locked. Gross paid can never exceed the order total (overpayment is rejected at
 * creation), so net = paid − refunded stays within [0, total].
 */
export async function recomputePaymentState(tx: Tx, cafeId: string, orderId: string): Promise<PaymentState> {
  const [received, refunded] = await Promise.all([
    tx.payment.aggregate({
      where: { cafeId, orderId, status: { in: [...RECEIVED_STATUSES] } },
      _sum: { amount: true },
    }),
    tx.refund.aggregate({ where: { cafeId, orderId, status: 'COMPLETED' }, _sum: { amount: true } }),
  ]);
  const paid = money(received._sum.amount ?? 0);
  const refundTotal = money(refunded._sum.amount ?? 0);
  const net = paid.sub(refundTotal);
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { total: true } });
  if (!order) throw new NotFoundException('ORDER_NOT_FOUND');
  const total = dec(order.total);
  let paymentStatus: PaymentState['paymentStatus'];
  if (refundTotal.gt(0)) paymentStatus = net.gt(0) ? 'PARTIALLY_REFUNDED' : 'REFUNDED';
  else if (net.lte(0)) paymentStatus = 'UNPAID';
  else if (net.lt(total)) paymentStatus = 'PARTIALLY_PAID';
  else paymentStatus = 'PAID';
  await tx.order.update({
    where: { id: orderId },
    data: { paymentStatus, paidAmount: paid.toFixed(2), refundedAmount: refundTotal.toFixed(2) },
  });
  return { paymentStatus, paidAmount: paid, refundedAmount: refundTotal, outstanding: total.sub(net).toDecimalPlaces(2, ROUND_HALF_UP) };
}

/** Open register session for a branch, or null. */
export async function openSession(tx: Tx, cafeId: string, branchId: string, registerId?: string) {
  return tx.registerSession.findFirst({
    where: { cafeId, branchId, status: 'OPEN', ...(registerId ? { registerId } : {}) },
    orderBy: { openedAt: 'desc' },
  });
}
