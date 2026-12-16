import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';

import type { FinancePageQuery, ReconciliationDto, ReconciliationResolveDto } from './finance.dto';
import type { Access } from './finance.policy';
import { allowedBranches, assertBranch, isManager } from './finance.policy';
import { FinanceRepository, audit, dayBounds, dec, idempotent, meta, rangeBounds } from './finance.repository';
import { toCsv } from './payments.service';

const RECEIVED = ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] as const;
const { ROUND_HALF_UP } = Decimal;

/**
 * Per branch + operational day reconciliation. Each run appends an immutable snapshot that
 * preserves every source record it evaluated (payment/refund/expense/session ids and figures).
 * expectedCash vs recordedCash compare system-expected against counted closing balances of the
 * sessions closed that day; any difference marks the run DISCREPANCY (note required).
 */
@Injectable()
export class ReconciliationService {
  constructor(protected readonly repo: FinanceRepository) {}

  private present(r: {
    id: string; branchId: string; date: Date; currency: string; paymentsByMethod: unknown; paymentsTotal: Decimal;
    refundsTotal: Decimal; expensesTotal: Decimal; outstandingTotal: Decimal; expectedCash: Decimal;
    recordedCash: Decimal; discrepancy: Decimal; status: string; note: string; computedAt: Date; createdBy: string;
    resolvedBy: string | null; resolvedAt: Date | null;
    branch?: { name: string } | null;
  }, includeSnapshot = false, snapshot?: unknown) {
    return {
      id: r.id,
      branchId: r.branchId,
      branchName: r.branch?.name ?? null,
      date: r.date.toISOString().slice(0, 10),
      currency: r.currency,
      paymentsByMethod: r.paymentsByMethod,
      paymentsTotal: dec(r.paymentsTotal).toFixed(2),
      refundsTotal: dec(r.refundsTotal).toFixed(2),
      expensesTotal: dec(r.expensesTotal).toFixed(2),
      outstandingTotal: dec(r.outstandingTotal).toFixed(2),
      expectedCash: dec(r.expectedCash).toFixed(2),
      recordedCash: dec(r.recordedCash).toFixed(2),
      discrepancy: dec(r.discrepancy).toFixed(2),
      status: r.status,
      note: r.note,
      computedAt: r.computedAt.toISOString(),
      createdBy: r.createdBy,
      resolvedBy: r.resolvedBy,
      resolvedAt: r.resolvedAt?.toISOString() ?? null,
      ...(includeSnapshot ? { snapshot: snapshot ?? null } : {}),
    };
  }

  /** Compute and persist the snapshot for one branch/day. Idempotent by requestId. */
  async create(access: Access, dto: ReconciliationDto) {
    if (!isManager(access)) throw new NotFoundException('NOT_FOUND'); // managers only (controller also guards)
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, dto, 'reconciliation', async () => {
        const branch = await assertBranch(tx, access, dto.branchId);
        const { from, to } = dayBounds(dto.date);

        const payments = await tx.payment.findMany({
          where: { cafeId: access.cafeId, branchId: branch.id, createdAt: { gte: from, lt: to }, status: { in: [...RECEIVED] } },
          select: { id: true, method: true, amount: true },
        });
        const byMethod: Record<string, { total: string; count: number }> = {};
        let paymentsTotal = new Decimal(0);
        for (const p of payments) {
          const key = p.method as string;
          byMethod[key] ??= { total: '0', count: 0 };
          const acc = new Decimal(byMethod[key].total).add(dec(p.amount));
          byMethod[key] = { total: acc.toFixed(2), count: byMethod[key].count + 1 };
          paymentsTotal = paymentsTotal.add(dec(p.amount));
        }

        const refunds = await tx.refund.findMany({
          where: { cafeId: access.cafeId, status: 'COMPLETED', createdAt: { gte: from, lt: to }, payment: { branchId: branch.id } },
          select: { id: true, amount: true },
        });
        const refundsTotal = refunds.reduce((s, r) => s.add(dec(r.amount)), new Decimal(0));

        const expenses = await tx.expense.findMany({
          where: { cafeId: access.cafeId, branchId: branch.id, status: 'APPROVED', expenseDate: { gte: from, lt: to } },
          select: { id: true, amount: true, category: true },
        });
        const expensesTotal = expenses.reduce((s, e) => s.add(dec(e.amount)), new Decimal(0));

        // Outstanding over that day's live orders: total − paid + refunded (per order ≥ 0).
        const orders = await tx.order.findMany({
          where: {
            cafeId: access.cafeId,
            branchId: branch.id,
            createdAt: { gte: from, lt: to },
            deletedAt: null,
            status: { notIn: ['CANCELLED', 'REJECTED'] },
          },
          select: { id: true, total: true, paidAmount: true, refundedAmount: true },
        });
        const outstandingTotal = orders.reduce(
          (s, o) => s.add(dec(o.total).sub(dec(o.paidAmount)).add(dec(o.refundedAmount))),
          new Decimal(0),
        );

        // Cash ground truth: sessions closed that day, expected vs counted.
        const sessions = await tx.registerSession.findMany({
          where: { cafeId: access.cafeId, branchId: branch.id, status: 'CLOSED', closedAt: { gte: from, lt: to } },
          select: { id: true, expectedClosing: true, countedClosing: true, discrepancy: true },
        });
        const openSessions = await tx.registerSession.count({
          where: { cafeId: access.cafeId, branchId: branch.id, status: 'OPEN' },
        });
        const expectedCash = sessions.reduce((s, x) => s.add(dec(x.expectedClosing ?? 0)), new Decimal(0));
        const recordedCash = sessions.reduce((s, x) => s.add(dec(x.countedClosing ?? 0)), new Decimal(0));
        const discrepancy = recordedCash.sub(expectedCash).toDecimalPlaces(2, ROUND_HALF_UP);

        const row = await tx.reconciliation.create({
          data: {
            cafeId: access.cafeId,
            branchId: branch.id,
            date: from,
            currency: branch.currency,
            paymentsByMethod: byMethod as never,
            paymentsTotal: paymentsTotal.toFixed(2),
            refundsTotal: refundsTotal.toFixed(2),
            expensesTotal: expensesTotal.toFixed(2),
            outstandingTotal: outstandingTotal.toFixed(2),
            expectedCash: expectedCash.toFixed(2),
            recordedCash: recordedCash.toFixed(2),
            discrepancy: discrepancy.toFixed(2),
            status: discrepancy.isZero() ? 'BALANCED' : 'DISCREPANCY',
            note: dto.note ?? '',
            snapshot: {
              payments: payments.map((p) => p.id),
              refunds: refunds.map((r) => r.id),
              expenses: expenses.map((e) => e.id),
              sessions: sessions.map((s) => ({
                id: s.id,
                expected: dec(s.expectedClosing ?? 0).toFixed(2),
                counted: dec(s.countedClosing ?? 0).toFixed(2),
                discrepancy: dec(s.discrepancy ?? 0).toFixed(2),
              })),
              orders: orders.map((o) => o.id),
              openSessionsAtClose: openSessions,
              rule: 'expected = opening + inflows - outflows per session; discrepancy = counted - expected',
            },
            createdBy: access.userId,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          branchId: branch.id,
          actorId: access.userId,
          action: 'reconciliation.create',
          entityType: 'Reconciliation',
          entityId: row.id,
          after: {
            date: dto.date,
            status: row.status,
            paymentsTotal: row.paymentsTotal.toString(),
            discrepancy: row.discrepancy.toString(),
          },
          requestId: dto.requestId,
        });
        return row.id;
      }),
    );
    return { ...(await this.get(access, result.id, true)), replay: result.replay };
  }

  /** Mark a DISCREPANCY run resolved; every evaluated figure stays byte-identical (DB guarded). */
  async resolve(access: Access, id: string, dto: ReconciliationResolveDto) {
    const result = await this.repo.tx(async (tx) =>
      idempotent(tx, access.cafeId, { ...dto, reconciliationId: id }, 'reconciliation.resolve', async () => {
        const row = await tx.reconciliation.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!row) throw new NotFoundException('RECONCILIATION_NOT_FOUND');
        await assertBranch(tx, access, row.branchId);
        if (row.status !== 'DISCREPANCY') throw new ConflictException('RECONCILIATION_STATUS');
        await tx.reconciliation.update({
          where: { id },
          data: { status: 'RESOLVED', resolvedBy: access.userId, resolvedAt: new Date() },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          branchId: row.branchId,
          actorId: access.userId,
          action: 'reconciliation.resolve',
          entityType: 'Reconciliation',
          entityId: id,
          before: { status: 'DISCREPANCY' },
          after: { status: 'RESOLVED', note: dto.note ?? '' },
          requestId: dto.requestId,
        });
        return id;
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
        ...(q.status ? { status: q.status as never } : {}),
        ...(range ? { date: { gte: range.from, lt: range.to } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.reconciliation.findMany({ where, include: { branch: { select: { name: true } } }, orderBy: { date: 'desc' }, skip: (page - 1) * limit, take: limit }),
        tx.reconciliation.count({ where }),
      ]);
      return { data: rows.map((r) => this.present(r as never)), meta: meta(page, limit, total) };
    });
  }

  async exportCsv(access: Access, q: FinancePageQuery): Promise<string> {
    const res = await this.list(access, { ...q, page: 1, limit: 10000 });
    const header = ['id', 'branch', 'date', 'currency', 'paymentsTotal', 'refundsTotal', 'expensesTotal', 'outstanding', 'expectedCash', 'recordedCash', 'discrepancy', 'status', 'note'];
    const rows = res.data.map((r) => [
      r.id, r.branchName ?? r.branchId, r.date, r.currency, r.paymentsTotal, r.refundsTotal, r.expensesTotal,
      r.outstandingTotal, r.expectedCash, r.recordedCash, r.discrepancy, r.status, r.note,
    ]);
    return toCsv(header, rows);
  }

  async get(access: Access, id: string, includeSnapshot = false) {
    const row = await this.repo.db.reconciliation.findFirst({ where: { id, cafeId: access.cafeId }, include: { branch: { select: { name: true } } } });
    if (!row) throw new NotFoundException('RECONCILIATION_NOT_FOUND');
    await assertBranch(this.repo.db, access, row.branchId);
    return this.present(row as never, includeSnapshot, row.snapshot);
  }
}
