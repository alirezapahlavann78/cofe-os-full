import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';

import { LoyaltyService } from '../crm/loyalty.service';

import type { FinancePageQuery, RefundApproveDto, RefundDto, RefundRejectDto } from './finance.dto';
import type { Access } from './finance.policy';
import { allowedBranches, assertBranch } from './finance.policy';
import { FinanceRepository, audit, dec, idempotent, meta, money, rangeBounds, recomputePaymentState, type Tx } from './finance.repository';
import { toCsv } from './payments.service';

const REFUND_STATUSES = ['PENDING', 'COMPLETED', 'REJECTED'] as const;

/**
 * Refunds are two-step: Managers create a PENDING refund, Managers approve or reject it.
 * Approval posts the compensating cash OUTFLOW (CASH method, open session required) and never
 * touches the original payment row — history stays intact. Refundable headroom counts PENDING
 * and COMPLETED refunds so concurrent requests cannot over-refund.
 */
@Injectable()
export class RefundsService {
  constructor(
    protected readonly repo: FinanceRepository,
    /** Injected by FinanceModule via CrmModule; absent in unit tests → hook skipped. */
    @Optional() protected readonly loyalty?: LoyaltyService,
  ) {}

  private present(r: {
    id: string; paymentId: string; orderId: string; amount: Decimal; currency: string; method: string;
    reason: string; reference: string; status: string; sessionId: string | null; createdBy: string;
    approvedBy: string | null; approvedAt: Date | null; rejectReason: string; createdAt: Date;
    payment?: { amount: Decimal; status: string; branchId: string; branch?: { name: string } | null; order?: { id: string } | null } | null;
  }) {
    return {
      id: r.id,
      paymentId: r.paymentId,
      orderId: r.orderId,
      orderRef: r.payment?.order?.id ?? null,
      branchId: r.payment?.branchId ?? null,
      branchName: r.payment?.branch?.name ?? null,
      paymentAmount: r.payment ? dec(r.payment.amount).toFixed(2) : null,
      amount: dec(r.amount).toFixed(2),
      currency: r.currency,
      method: r.method,
      reason: r.reason,
      reference: r.reference,
      status: r.status,
      sessionId: r.sessionId,
      createdBy: r.createdBy,
      approvedBy: r.approvedBy,
      approvedAt: r.approvedAt?.toISOString() ?? null,
      rejectReason: r.rejectReason,
      createdAt: r.createdAt.toISOString(),
    };
  }

  private include = {
    payment: {
      select: {
        amount: true, status: true, branchId: true,
        branch: { select: { name: true } },
        order: { select: { id: true } },
      },
    },
  } as const;

  /** Create a PENDING refund; the amount may not exceed payment − (PENDING + COMPLETED refunds). */
  async create(access: Access, dto: RefundDto) {
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, dto, 'refund', async () => {
        // Lock the payment row: concurrent refund requests on one payment serialize here.
        const rows = await tx.$queryRaw<
          { id: string; orderId: string; branchId: string; amount: Decimal; currency: string; status: string }[]
        >`
          SELECT id, "orderId", "branchId", amount, currency, status FROM "Payment"
          WHERE "id" = ${dto.paymentId} AND "cafeId" = ${access.cafeId} FOR UPDATE`;
        const payment = rows[0];
        if (!payment) throw new NotFoundException('PAYMENT_NOT_FOUND');
        if (!['COMPLETED', 'PARTIALLY_REFUNDED'].includes(payment.status)) {
          throw new ConflictException('PAYMENT_NOT_REFUNDABLE');
        }
        await assertBranch(tx, access, payment.branchId);
        const amount = money(dto.amount);
        if (amount.lte(0)) throw new BadRequestException('AMOUNT_INVALID');
        const pending = await tx.refund.aggregate({
          where: { paymentId: payment.id, status: { in: ['PENDING', 'COMPLETED'] } },
          _sum: { amount: true },
        });
        const refundable = dec(payment.amount).sub(dec(pending._sum.amount ?? 0));
        if (amount.gt(refundable)) throw new ConflictException('REFUND_EXCEEDS');
        if (dto.sessionId) {
          const hinted = await tx.registerSession.findFirst({
            where: { id: dto.sessionId, cafeId: access.cafeId },
            select: { id: true },
          });
          if (!hinted) throw new BadRequestException('SESSION_NOT_FOUND');
        }
        const refund = await tx.refund.create({
          data: {
            cafeId: access.cafeId,
            paymentId: payment.id,
            orderId: payment.orderId,
            amount: amount.toFixed(2),
            currency: payment.currency,
            method: dto.method,
            reason: dto.reason,
            reference: dto.reference ?? '',
            status: 'PENDING',
            sessionId: dto.sessionId ?? null,
            createdBy: access.userId,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          branchId: payment.branchId,
          actorId: access.userId,
          action: 'refund.create',
          entityType: 'Refund',
          entityId: refund.id,
          after: { status: 'PENDING', amount: amount.toFixed(2), paymentId: payment.id, reason: dto.reason },
          requestId: dto.requestId,
        });
        return refund.id;
      }),
    );
    return { ...(await this.get(access, result.id)), replay: result.replay };
  }

  /** Approve a PENDING refund: marks it COMPLETED, posts cash outflow, updates payment + order state. */
  async approve(access: Access, id: string, dto: RefundApproveDto) {
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, { ...dto, refundId: id }, 'refund.approve', async () => {
        const refund = await tx.refund.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!refund) throw new NotFoundException('REFUND_NOT_FOUND');
        if (refund.status !== 'PENDING') throw new ConflictException('REFUND_STATUS');
        const payment = await this.lockPayment(tx, access.cafeId, refund.paymentId);
        await assertBranch(tx, access, payment.branchId);

        let sessionId: string | null = refund.sessionId;
        if (refund.method === 'CASH') {
          const wanted = dto.sessionId ?? refund.sessionId;
          if (!wanted) throw new BadRequestException('SESSION_REQUIRED');
          const session = await tx.registerSession.findFirst({
            where: { id: wanted, cafeId: access.cafeId, status: 'OPEN' },
            select: { id: true, registerId: true, branchId: true },
          });
          if (!session) throw new ConflictException('SESSION_NOT_OPEN');
          if (session.branchId !== payment.branchId) throw new BadRequestException('BRANCH_MISMATCH');
          sessionId = session.id;
          await tx.cashTransaction.create({
            data: {
              cafeId: access.cafeId,
              sessionId: session.id,
              registerId: session.registerId,
              branchId: payment.branchId,
              direction: 'OUTFLOW',
              kind: 'REFUND',
              amount: refund.amount.toFixed(2),
              refundId: refund.id,
              note: refund.reason,
              createdBy: access.userId,
            },
          });
        }

        await tx.refund.update({
          where: { id: refund.id },
          data: { status: 'COMPLETED', approvedBy: access.userId, approvedAt: new Date(), sessionId },
        });

        // Payment-level status follows completed refunds against that payment.
        const completed = await tx.refund.aggregate({
          where: { paymentId: payment.id, status: 'COMPLETED' },
          _sum: { amount: true },
        });
        const refunded = dec(completed._sum.amount ?? 0);
        const paymentStatus = refunded.gte(dec(payment.amount)) ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
        await tx.payment.update({ where: { id: payment.id }, data: { status: paymentStatus } });

        const state = await recomputePaymentState(tx, access.cafeId, payment.orderId);
        await audit(tx, {
          cafeId: access.cafeId,
          branchId: payment.branchId,
          actorId: access.userId,
          action: 'refund.approve',
          entityType: 'Refund',
          entityId: refund.id,
          before: { status: 'PENDING', paymentStatus: payment.status },
          after: {
            status: 'COMPLETED', paymentStatus,
            orderPaymentStatus: state.paymentStatus,
            paidAmount: state.paidAmount.toFixed(2),
            refundedAmount: state.refundedAmount.toFixed(2),
          },
          requestId: dto.requestId,
        });
        // Loyalty: proportionally reverse the points this payment earned.
        if (this.loyalty) {
          await this.loyalty.onRefundCompleted(tx, access, {
            refundId: refund.id,
            paymentId: payment.id,
            paymentAmount: payment.amount.toFixed(2),
          });
        }
        return refund.id;
      }),
    );
    return { ...(await this.get(access, result.id)), replay: result.replay };
  }

  /** Reject a PENDING refund; its amount returns to the refundable headroom. */
  async reject(access: Access, id: string, dto: RefundRejectDto) {
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, { ...dto, refundId: id }, 'refund.reject', async () => {
        const refund = await tx.refund.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!refund) throw new NotFoundException('REFUND_NOT_FOUND');
        if (refund.status !== 'PENDING') throw new ConflictException('REFUND_STATUS');
        const payment = await this.lockPayment(tx, access.cafeId, refund.paymentId);
        await tx.refund.update({ where: { id: refund.id }, data: { status: 'REJECTED', rejectReason: dto.reason } });
        await audit(tx, {
          cafeId: access.cafeId,
          branchId: payment.branchId,
          actorId: access.userId,
          action: 'refund.reject',
          entityType: 'Refund',
          entityId: refund.id,
          before: { status: 'PENDING' },
          after: { status: 'REJECTED', reason: dto.reason },
          requestId: dto.requestId,
        });
        return refund.id;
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
      if (q.status && !REFUND_STATUSES.includes(q.status as never)) throw new BadRequestException('STATUS_INVALID');
      const where = {
        cafeId: access.cafeId,
        payment: { branchId: { in: branchIds } },
        ...(q.orderId ? { orderId: q.orderId } : {}),
        ...(q.method && q.method !== 'all' ? { method: q.method as never } : {}),
        ...(q.status ? { status: q.status as never } : {}),
        ...(range ? { createdAt: { gte: range.from, lt: range.to } } : {}),
        ...(q.search ? { reason: { contains: q.search, mode: 'insensitive' as const } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.refund.findMany({ where, include: this.include, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
        tx.refund.count({ where }),
      ]);
      return { data: rows.map((r) => this.present(r as never)), meta: meta(page, limit, total) };
    });
  }

  async exportCsv(access: Access, q: FinancePageQuery): Promise<string> {
    const res = await this.list(access, { ...q, page: 1, limit: 10000 });
    const header = ['id', 'order', 'branch', 'paymentAmount', 'amount', 'currency', 'method', 'status', 'reason', 'reference', 'createdBy', 'approvedBy', 'createdAt'];
    const rows = res.data.map((r) => [
      r.id, r.orderRef ?? r.orderId, r.branchName ?? '', r.paymentAmount ?? '', r.amount, r.currency,
      r.method, r.status, r.reason, r.reference, r.createdBy, r.approvedBy ?? '', r.createdAt,
    ]);
    return toCsv(header, rows);
  }

  async get(access: Access, id: string) {
    const refund = await this.repo.db.refund.findFirst({ where: { id, cafeId: access.cafeId }, include: this.include });
    if (!refund) throw new NotFoundException('REFUND_NOT_FOUND');
    if (refund.payment?.branchId) {
      const rows = await allowedBranches(this.repo.db, access, [refund.payment.branchId]);
      if (!rows.length) throw new ForbiddenException('BRANCH_FORBIDDEN');
    }
    return this.present(refund as never);
  }

  private async lockPayment(tx: Tx, cafeId: string, paymentId: string) {
    const rows = await tx.$queryRaw<
      { id: string; orderId: string; branchId: string; amount: Decimal; currency: string; status: string }[]
    >`
      SELECT id, "orderId", "branchId", amount, currency, status FROM "Payment"
      WHERE "id" = ${paymentId} AND "cafeId" = ${cafeId} FOR UPDATE`;
    const payment = rows[0];
    if (!payment) throw new NotFoundException('PAYMENT_NOT_FOUND');
    return payment;
  }
}
