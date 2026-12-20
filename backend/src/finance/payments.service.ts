import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';

import { LoyaltyService } from '../crm/loyalty.service';

import type { FinancePageQuery, PaymentDto } from './finance.dto';
import type { Access } from './finance.policy';
import { allowedBranches, assertBranch } from './finance.policy';
import {
  FinanceRepository, audit, dec, idempotent, lockOrder, meta, money, rangeBounds,
  recomputePaymentState,
} from './finance.repository';

const RECEIVED = ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] as const;
const PAYMENT_STATUSES = ['PENDING', ...RECEIVED, 'FAILED', 'CANCELLED'];

function requireStatus(value: string): string {
  if (!PAYMENT_STATUSES.includes(value)) throw new BadRequestException('STATUS_INVALID');
  return value;
}
const { ROUND_HALF_UP } = Decimal;

interface PaymentRow {
  id: string;
  orderId: string;
  branchId: string;
  sessionId: string | null;
  cashierId: string;
  method: string;
  amount: Decimal;
  currency: string;
  status: string;
  reference: string;
  note: string;
  createdAt: Date;
  completedAt: Date | null;
  order?: { id: string; total: Decimal; paymentStatus: string };
  branch?: { name: string } | null;
  refunds?: { amount: Decimal; status: string }[];
  cashierName?: string | null;
}

@Injectable()
export class PaymentsService {
  constructor(
    protected readonly repo: FinanceRepository,
    /** Injected by FinanceModule via CrmModule; absent in unit tests → hook skipped. */
    @Optional() protected readonly loyalty?: LoyaltyService,
  ) {}

  present(r: PaymentRow) {
    const refundTotal = (r.refunds ?? [])
      .filter((x) => x.status === 'COMPLETED')
      .reduce((s, x) => s.add(dec(x.amount)), new Decimal(0));
    return {
      id: r.id,
      orderId: r.orderId,
      orderRef: r.order?.id ?? null,
      orderTotal: r.order ? dec(r.order.total).toFixed(2) : null,
      branchId: r.branchId,
      branchName: r.branch?.name ?? null,
      sessionId: r.sessionId,
      cashierId: r.cashierId,
      cashierName: r.cashierName ?? null,
      method: r.method,
      amount: dec(r.amount).toFixed(2),
      currency: r.currency,
      status: r.status,
      reference: r.reference,
      note: r.note,
      refundTotal: refundTotal.toFixed(2),
      createdAt: r.createdAt.toISOString(),
      completedAt: r.completedAt?.toISOString() ?? null,
    };
  }

  private include = {
    order: { select: { id: true, total: true, paymentStatus: true } },
    branch: { select: { name: true } },
    refunds: { select: { amount: true, status: true } },
  } as const;

  /**
   * Record a payment against an order. Gross paid can never exceed the order total: an attempt
   * that would overpay is rejected with OVERPAYMENT (the only sanctioned overpayment rule).
   * CASH payments must reference an open register session of the order's branch and post an
   * INFLOW cash transaction inside the same transaction. Order payment state is recomputed from
   * the locked order row — clients can never set PAID directly.
   */
  async create(access: Access, dto: PaymentDto) {
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, dto, 'payment', async () => {
        const order = await lockOrder(tx, access.cafeId, dto.orderId);
        const branchId = order.branchId ?? dto.branchId;
        if (!branchId) throw new BadRequestException('BRANCH_REQUIRED');
        if (order.branchId && dto.branchId && dto.branchId !== order.branchId) {
          throw new BadRequestException('BRANCH_MISMATCH');
        }
        await assertBranch(tx, access, branchId);
        const amount = money(dto.amount);
        if (amount.lte(0)) throw new BadRequestException('AMOUNT_INVALID');
        if (dec(order.paidAmount).add(amount).gt(dec(order.total))) throw new ConflictException('OVERPAYMENT');

        let session: { id: string; registerId: string; branchId: string } | null = null;
        if (dto.method === 'CASH' || dto.sessionId) {
          if (dto.method === 'CASH' && !dto.sessionId) throw new BadRequestException('SESSION_REQUIRED');
          if (dto.sessionId) {
            session = await tx.registerSession.findFirst({
              where: { id: dto.sessionId, cafeId: access.cafeId, status: 'OPEN' },
              select: { id: true, registerId: true, branchId: true },
            });
            if (!session) throw new ConflictException('SESSION_NOT_OPEN');
            if (session.branchId !== branchId) throw new BadRequestException('BRANCH_MISMATCH');
          }
        }

        const payment = await tx.payment.create({
          data: {
            cafeId: access.cafeId,
            orderId: order.id,
            branchId,
            sessionId: session?.id ?? null,
            cashierId: access.userId,
            method: dto.method,
            amount: amount.toFixed(2),
            currency: order.currency,
            status: 'COMPLETED',
            reference: dto.reference ?? '',
            note: dto.note ?? '',
            requestId: dto.requestId,
            completedAt: new Date(),
          },
        });
        if (session && dto.method === 'CASH') {
          await tx.cashTransaction.create({
            data: {
              cafeId: access.cafeId,
              sessionId: session.id,
              registerId: session.registerId,
              branchId,
              direction: 'INFLOW',
              kind: 'PAYMENT',
              amount: amount.toFixed(2),
              paymentId: payment.id,
              note: dto.note ?? '',
              createdBy: access.userId,
            },
          });
        }
        const state = await recomputePaymentState(tx, access.cafeId, order.id);
        await audit(tx, {
          cafeId: access.cafeId,
          branchId,
          actorId: access.userId,
          action: 'payment.create',
          entityType: 'Payment',
          entityId: payment.id,
          before: { paymentStatus: order.paymentStatus, paidAmount: dec(order.paidAmount).toFixed(2) },
          after: {
            paymentStatus: state.paymentStatus,
            paidAmount: state.paidAmount.toFixed(2),
            refundedAmount: state.refundedAmount.toFixed(2),
            outstanding: state.outstanding.toFixed(2),
          },
          requestId: dto.requestId,
        });
        // Loyalty: award points for this completed payment (no-op without settings/customer).
        if (this.loyalty) {
          await this.loyalty.onPaymentCompleted(tx, access, {
            paymentId: payment.id,
            orderId: order.id,
            amount: amount.toFixed(2),
          });
        }
        return payment.id;
      }),
    );
    return { ...(await this.get(access, result.id)), replay: result.replay };
  }

  async list(access: Access, q: FinancePageQuery) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    return this.repo.tx(async (tx) => {
      const branches = await allowedBranches(tx, access, q.branchId ? [q.branchId] : undefined);
      const branchIds = branches.map((b) => b.id);
      const range = q.dateFrom && q.dateTo ? rangeBounds(q.dateFrom, q.dateTo) : null;
      const where = {
        cafeId: access.cafeId,
        branchId: { in: branchIds },
        ...(q.orderId ? { orderId: q.orderId } : {}),
        ...(q.registerId ? { session: { registerId: q.registerId } } : {}),
        ...(q.cashierId ? { cashierId: q.cashierId } : {}),
        ...(q.method && q.method !== 'all' ? { method: q.method as never } : {}),
        ...(q.status ? { status: requireStatus(q.status) as never } : {}),
        ...(range ? { createdAt: { gte: range.from, lt: range.to } } : {}),
        ...(q.search
          ? { OR: [{ reference: { contains: q.search, mode: 'insensitive' as const } }, { note: { contains: q.search, mode: 'insensitive' as const } }] }
          : {}),
      };
      const [rows, total] = await Promise.all([
        tx.payment.findMany({ where, include: this.include, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
        tx.payment.count({ where }),
      ]);
      const names = await cashierNames(tx, rows.map((r) => r.cashierId));
      return { data: rows.map((r) => this.present({ ...r, cashierName: names.get(r.cashierId) ?? null })), meta: meta(page, limit, total) };
    });
  }

  /** Filtered CSV export of the payment list (same filters as list(), capped at 10 000 rows). */
  async exportCsv(access: Access, q: FinancePageQuery): Promise<string> {
    const res = await this.list(access, { ...q, page: 1, limit: 10000 });
    const header = ['id', 'order', 'branch', 'cashier', 'method', 'amount', 'currency', 'status', 'reference', 'note', 'createdAt'];
    const rows = res.data.map((r) => [
      r.id, r.orderRef ?? r.orderId, r.branchName ?? '', r.cashierName ?? r.cashierId,
      r.method, r.amount, r.currency, r.status, r.reference, r.note, r.createdAt,
    ]);
    return toCsv(header, rows);
  }

  async get(access: Access, id: string) {
    const payment = await this.repo.db.payment.findFirst({
      where: { id, cafeId: access.cafeId },
      include: {
        order: { select: { id: true, total: true, paymentStatus: true } },
        branch: { select: { name: true } },
        refunds: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!payment) throw new NotFoundException('PAYMENT_NOT_FOUND');
    await this.branch(access, payment.branchId);
    const names = await cashierNames(this.repo.db, [payment.cashierId]);
    return this.present({ ...payment, cashierName: names.get(payment.cashierId) ?? null } as PaymentRow);
  }

  /** All payments recorded for one order (detail/POS panel). */
  async orderPayments(access: Access, orderId: string) {
    return this.repo.tx(async (tx) => {
      const order = await tx.order.findFirst({ where: { id: orderId, cafeId: access.cafeId }, select: { id: true, branchId: true, total: true, paidAmount: true, refundedAmount: true, paymentStatus: true } });
      if (!order) throw new NotFoundException('ORDER_NOT_FOUND');
      if (order.branchId) await this.branch(access, order.branchId);
      const rows = await tx.payment.findMany({
        where: { cafeId: access.cafeId, orderId },
        include: this.include,
        orderBy: { createdAt: 'asc' },
      });
      const state = await this.orderState(access, orderId);
      return {
        orderId,
        orderRef: order.id,
        paymentStatus: order.paymentStatus,
        total: dec(order.total).toFixed(2),
        paidAmount: dec(order.paidAmount).toFixed(2),
        refundedAmount: dec(order.refundedAmount).toFixed(2),
        outstanding: state.outstanding,
        payments: rows.map((r) => this.present(r as PaymentRow)),
      };
    });
  }

  /** Backend-computed outstanding for one order: total − (paid − refunded), never negative. */
  async orderState(access: Access, orderId: string): Promise<{ outstanding: string }> {
    const order = await this.repo.db.order.findFirst({
      where: { id: orderId, cafeId: access.cafeId },
      select: { total: true, paidAmount: true, refundedAmount: true },
    });
    if (!order) throw new NotFoundException('ORDER_NOT_FOUND');
    const outstanding = dec(order.total).sub(dec(order.paidAmount)).add(dec(order.refundedAmount));
    return { outstanding: outstanding.toDecimalPlaces(2, ROUND_HALF_UP).toFixed(2) };
  }

  private async branch(access: Access, branchId: string) {
    const rows = await allowedBranches(this.repo.db, access, [branchId]);
    if (!rows.length) throw new ForbiddenException('BRANCH_FORBIDDEN');
    return rows[0];
  }
}

/** Batch-resolve cashier display names (Payment.cashierId is a plain user id, no relation). */
export async function cashierNames(
  tx: { user: { findMany: (args: unknown) => Promise<{ id: string; name: string }[]> } },
  ids: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const users = await tx.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
  return new Map(users.map((u) => [u.id, u.name]));
}

/** RFC 4180 CSV with a UTF-8 BOM so Excel renders Persian text correctly. */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}
