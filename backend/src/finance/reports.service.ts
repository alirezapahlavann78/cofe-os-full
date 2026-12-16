import { OPERATIONS_ZONE } from '@cafe/contracts/orders';
import { BadRequestException, Injectable } from '@nestjs/common';
import type { OrderStatus, Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';


import type { ReportQuery } from './finance.dto';
import type { Access } from './finance.policy';
import { allowedBranches } from './finance.policy';
import { FinanceRepository, dec, div2, meta, rangeBounds, type Tx } from './finance.repository';
import { toCsv } from './payments.service';

const RECEIVED = ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] as const;
const LIVELY = { notIn: ['CANCELLED', 'REJECTED'] as OrderStatus[] };
const { ROUND_HALF_UP } = Decimal;

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: OPERATIONS_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
function opsDay(d: Date): string {
  return dayFmt.format(d);
}
function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return opsDay(new Date(Date.UTC(y, m - 1, d + n)));
}
function monthStart(day: string): string {
  return day.slice(0, 8) + '01';
}

interface Kpis {
  range: { from: string; to: string };
  orderCount: number;
  grossSales: string;
  discounts: string;
  refundsTotal: string;
  netSales: string;
  paymentsReceived: string;
  paymentCount: number;
  outstanding: string;
  expensesApproved: string;
  expenseCount: number;
  estimatedCogs: string;
  estimatedGrossProfit: string;
  estimatedNetResult: string;
  averageOrderValue: string;
  cashBalance: string;
  paymentMethodDistribution: Record<string, { total: string; count: number }>;
  byCurrency: { currency: string; grossSales: string; paymentsReceived: string; refundsTotal: string; expensesApproved: string }[];
}

/**
 * Backend finance reports. Every figure is computed from immutable records with Decimal math;
 * "estimated" profit uses recorded recipe consumption costs and is never presented as audited.
 * Sales are labeled sales — never cash — and cash balance comes only from register movements.
 */
@Injectable()
export class ReportsService {
  constructor(protected readonly repo: FinanceRepository) {}

  /**
   * Runs `fn` inside one interactive transaction. The transaction must not outlive the callback —
   * returning the client itself would commit it and every later query would fail with
   * "Transaction already closed" — so callers pass a continuation instead.
   */
  private scope<T>(
    access: Access,
    branchId: string | undefined,
    fn: (ctx: { tx: Tx; branches: { id: string; name: string; currency: string }[]; branchIds: string[] }) => Promise<T>,
  ): Promise<T> {
    return this.repo.tx(async (tx) => {
      const branches = await allowedBranches(tx, access, branchId ? [branchId] : undefined);
      return fn({ tx, branches, branchIds: branches.map((b) => b.id) });
    });
  }

  /** Default window: last 30 operational days ending today (Asia/Tehran). */
  private bounds(q: ReportQuery): { from: Date; to: Date; fromDay: string; toDay: string } {
    const today = opsDay(new Date());
    const toDay = q.dateTo ?? today;
    const fromDay = q.dateFrom ?? addDays(toDay, -29);
    if (fromDay > toDay) throw new BadRequestException('RANGE_INVALID');
    const { from, to } = rangeBounds(fromDay, toDay);
    return { from, to, fromDay, toDay };
  }

  private async computeKpis(
    tx: Tx,
    access: Access,
    branchIds: string[],
    from: Date,
    to: Date,
  ): Promise<Kpis> {
    const orderWhere: Prisma.OrderWhereInput = {
      cafeId: access.cafeId,
      branchId: { in: branchIds },
      createdAt: { gte: from, lt: to },
      deletedAt: null,
      status: LIVELY,
    };

    const [orderAgg, salesByCurrency, payByMethod, payByCurrency, refundAgg, refundByCurrency, expenseAgg, expenseByCurrency, cogsAgg, cashByDirection, orderRows] =
      await Promise.all([
        tx.order.aggregate({ where: orderWhere, _sum: { total: true, discount: true }, _count: { _all: true } }),
        tx.order.groupBy({ by: ['currency'], where: orderWhere, _sum: { total: true } }),
        tx.payment.groupBy({
          by: ['method'],
          where: { cafeId: access.cafeId, branchId: { in: branchIds }, createdAt: { gte: from, lt: to }, status: { in: [...RECEIVED] } },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        tx.payment.groupBy({
          by: ['currency'],
          where: { cafeId: access.cafeId, branchId: { in: branchIds }, createdAt: { gte: from, lt: to }, status: { in: [...RECEIVED] } },
          _sum: { amount: true },
        }),
        tx.refund.aggregate({
          where: { cafeId: access.cafeId, status: 'COMPLETED', createdAt: { gte: from, lt: to }, payment: { branchId: { in: branchIds } } },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        tx.refund.groupBy({
          by: ['currency'],
          where: { cafeId: access.cafeId, status: 'COMPLETED', createdAt: { gte: from, lt: to }, payment: { branchId: { in: branchIds } } },
          _sum: { amount: true },
        }),
        tx.expense.aggregate({
          where: { cafeId: access.cafeId, branchId: { in: branchIds }, status: 'APPROVED', expenseDate: { gte: from, lt: to } },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        tx.expense.groupBy({
          by: ['currency'],
          where: { cafeId: access.cafeId, branchId: { in: branchIds }, status: 'APPROVED', expenseDate: { gte: from, lt: to } },
          _sum: { amount: true },
        }),
        tx.ingredientConsumption.aggregate({
          where: { cafeId: access.cafeId, consumption: { branchId: { in: branchIds }, consumedAt: { gte: from, lt: to } } },
          _sum: { totalCost: true },
        }),
        tx.cashTransaction.groupBy({
          by: ['direction'],
          where: { cafeId: access.cafeId, branchId: { in: branchIds } },
          _sum: { amount: true },
        }),
        tx.order.findMany({ where: orderWhere, select: { total: true, paidAmount: true, refundedAmount: true } }),
      ]);

    const grossSales = orderAgg._sum.total ?? 0;
    const discounts = orderAgg._sum.discount ?? 0;
    const refundsTotal = refundAgg._sum.amount ?? 0;
    const paymentsReceived = payByMethod.reduce((s, r) => s.add(dec(r._sum.amount ?? 0)), new Decimal(0));
    const expensesApproved = expenseAgg._sum.amount ?? 0;
    const estimatedCogs = cogsAgg._sum.totalCost ?? 0;
    const netSales = dec(grossSales).sub(dec(refundsTotal));
    const outstanding = orderRows.reduce((s, o) => s.add(dec(o.total).sub(dec(o.paidAmount)).add(dec(o.refundedAmount))), new Decimal(0));
    const estimatedGrossProfit = netSales.sub(dec(estimatedCogs));
    const estimatedNetResult = estimatedGrossProfit.sub(dec(expensesApproved));
    const cashIn = cashByDirection.find((c) => c.direction === 'INFLOW')?._sum.amount ?? 0;
    const cashOut = cashByDirection.find((c) => c.direction === 'OUTFLOW')?._sum.amount ?? 0;

    const currencies = new Set<string>([
      ...salesByCurrency.map((c) => c.currency),
      ...payByCurrency.map((c) => c.currency),
      ...refundByCurrency.map((c) => c.currency),
      ...expenseByCurrency.map((c) => c.currency),
    ]);
    const byCurrency = [...currencies].sort().map((currency) => ({
      currency,
      grossSales: (salesByCurrency.find((c) => c.currency === currency)?._sum.total ?? 0).toString(),
      paymentsReceived: (payByCurrency.find((c) => c.currency === currency)?._sum.amount ?? 0).toString(),
      refundsTotal: (refundByCurrency.find((c) => c.currency === currency)?._sum.amount ?? 0).toString(),
      expensesApproved: (expenseByCurrency.find((c) => c.currency === currency)?._sum.amount ?? 0).toString(),
    }));

    return {
      range: { from: from.toISOString(), to: to.toISOString() },
      orderCount: orderAgg._count._all,
      grossSales: dec(grossSales).toFixed(2),
      discounts: dec(discounts).toFixed(2),
      refundsTotal: dec(refundsTotal).toFixed(2),
      netSales: netSales.toFixed(2),
      paymentsReceived: paymentsReceived.toFixed(2),
      paymentCount: payByMethod.reduce((s, r) => s + r._count._all, 0),
      outstanding: outstanding.toFixed(2),
      expensesApproved: dec(expensesApproved).toFixed(2),
      expenseCount: expenseAgg._count._all,
      estimatedCogs: dec(estimatedCogs).toFixed(2),
      estimatedGrossProfit: estimatedGrossProfit.toFixed(2),
      estimatedNetResult: estimatedNetResult.toFixed(2),
      averageOrderValue: div2(netSales, orderAgg._count._all).toFixed(2),
      cashBalance: dec(cashIn).sub(dec(cashOut)).toFixed(2),
      paymentMethodDistribution: Object.fromEntries(
        payByMethod.map((r) => [r.method, { total: dec(r._sum.amount ?? 0).toFixed(2), count: r._count._all }]),
      ),
      byCurrency,
    };
  }

  private async trend(tx: Tx, access: Access, branchIds: string[], from: Date, to: Date) {
    const [orders, payments] = await Promise.all([
      tx.order.findMany({
        where: { cafeId: access.cafeId, branchId: { in: branchIds }, createdAt: { gte: from, lt: to }, deletedAt: null, status: LIVELY },
        select: { createdAt: true, total: true },
      }),
      tx.payment.findMany({
        where: { cafeId: access.cafeId, branchId: { in: branchIds }, createdAt: { gte: from, lt: to }, status: { in: [...RECEIVED] } },
        select: { createdAt: true, amount: true },
      }),
    ]);
    const bucket = new Map<string, { sales: Decimal; payments: Decimal; orders: number }>();
    const touch = (day: string) => {
      if (!bucket.has(day)) bucket.set(day, { sales: new Decimal(0), payments: new Decimal(0), orders: 0 });
      return bucket.get(day)!;
    };
    for (const o of orders) {
      const b = touch(opsDay(o.createdAt));
      b.sales = b.sales.add(dec(o.total));
      b.orders += 1;
    }
    for (const p of payments) touch(opsDay(p.createdAt)).payments = touch(opsDay(p.createdAt)).payments.add(dec(p.amount));
    return [...bucket.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, v]) => ({ date, sales: v.sales.toFixed(2), payments: v.payments.toFixed(2), orders: v.orders }));
  }

  private async recent(tx: Tx, access: Access, branchIds: string[], from: Date, to: Date) {
    const [payments, expenses, refunds] = await Promise.all([
      tx.payment.findMany({
        where: { cafeId: access.cafeId, branchId: { in: branchIds }, createdAt: { gte: from, lt: to } },
        orderBy: { createdAt: 'desc' }, take: 5,
        select: { id: true, amount: true, method: true, status: true, createdAt: true, branchId: true },
      }),
      tx.expense.findMany({
        where: { cafeId: access.cafeId, branchId: { in: branchIds }, expenseDate: { gte: from, lt: to }, status: 'APPROVED' },
        orderBy: { expenseDate: 'desc' }, take: 5,
        select: { id: true, amount: true, method: true, category: true, status: true, expenseDate: true, branchId: true },
      }),
      tx.refund.findMany({
        where: { cafeId: access.cafeId, status: 'COMPLETED', createdAt: { gte: from, lt: to }, payment: { branchId: { in: branchIds } } },
        orderBy: { createdAt: 'desc' }, take: 5,
        select: { id: true, amount: true, method: true, status: true, createdAt: true },
      }),
    ]);
    const rows = [
      ...payments.map((p) => ({ type: 'PAYMENT' as const, id: p.id, amount: dec(p.amount).toFixed(2), label: p.method, status: p.status, at: p.createdAt, branchId: p.branchId })),
      ...expenses.map((e) => ({ type: 'EXPENSE' as const, id: e.id, amount: dec(e.amount).toFixed(2), label: e.category, status: e.status, at: e.expenseDate, branchId: e.branchId })),
      ...refunds.map((r) => ({ type: 'REFUND' as const, id: r.id, amount: dec(r.amount).toFixed(2), label: r.method, status: r.status, at: r.createdAt, branchId: '' })),
    ];
    return rows.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 10).map((r) => ({ ...r, at: r.at.toISOString() }));
  }

  async dashboard(access: Access, q: ReportQuery) {
    const { from, to, fromDay, toDay } = this.bounds(q);
    return this.scope(access, q.branchId, async ({ tx, branches, branchIds }) => {
      const [kpis, trend, recent] = await Promise.all([
        this.computeKpis(tx, access, branchIds, from, to),
        this.trend(tx, access, branchIds, from, to),
        this.recent(tx, access, branchIds, from, to),
      ]);
      return {
        range: { from: fromDay, to: toDay },
        branches: branches.map((b) => ({ id: b.id, name: b.name, currency: b.currency })),
        kpis,
        trend,
        recent,
        currencyNote: kpis.byCurrency.length > 1 ? 'MULTI_CURRENCY' : kpis.byCurrency[0]?.currency ?? null,
      };
    });
  }

  private presetRange(kind: string, q: ReportQuery): { fromDay: string; toDay: string } {
    const today = opsDay(new Date());
    if (kind === 'daily') {
      const day = q.dateFrom ?? today;
      return { fromDay: day, toDay: day };
    }
    if (kind === 'weekly') {
      const toDay = q.dateTo ?? today;
      return { fromDay: addDays(toDay, -6), toDay };
    }
    if (kind === 'monthly') {
      const toDay = q.dateTo ?? today;
      return { fromDay: monthStart(toDay), toDay };
    }
    if (kind === 'custom') {
      if (!q.dateFrom || !q.dateTo) throw new BadRequestException('RANGE_REQUIRED');
      return { fromDay: q.dateFrom, toDay: q.dateTo };
    }
    throw new BadRequestException('REPORT_KIND_INVALID');
  }

  /** daily | weekly | monthly | custom: KPIs plus method/category/refund/trend breakdowns. */
  async report(access: Access, kind: string, q: ReportQuery) {
    const preset = this.presetRange(kind, q);
    const { from, to } = rangeBounds(preset.fromDay, preset.toDay);
    return this.scope(access, q.branchId, async ({ tx, branches, branchIds }) => {
    const [kpis, trend, expensesByCategory, refunds] = await Promise.all([
      this.computeKpis(tx, access, branchIds, from, to),
      this.trend(tx, access, branchIds, from, to),
      tx.expense.groupBy({
        by: ['category'],
        where: { cafeId: access.cafeId, branchId: { in: branchIds }, status: 'APPROVED', expenseDate: { gte: from, lt: to } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      tx.refund.findMany({
        where: { cafeId: access.cafeId, status: 'COMPLETED', createdAt: { gte: from, lt: to }, payment: { branchId: { in: branchIds } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { id: true, amount: true, currency: true, method: true, reason: true, createdAt: true, orderId: true },
      }),
    ]);
    return {
      kind,
      range: preset,
      branches: branches.map((b) => ({ id: b.id, name: b.name, currency: b.currency })),
      kpis,
      trend,
      paymentsByMethod: kpis.paymentMethodDistribution,
      expensesByCategory: expensesByCategory.map((c) => ({
        category: c.category,
        total: dec(c._sum.amount ?? 0).toFixed(2),
        count: c._count._all,
      })),
      refunds: refunds.map((r) => ({
        id: r.id, orderId: r.orderId, amount: dec(r.amount).toFixed(2), currency: r.currency,
        method: r.method, reason: r.reason, createdAt: r.createdAt.toISOString(),
      })),
      limitation: 'estimated profit uses recorded recipe consumption costs; it is not an audited figure',
    };
    });
  }

  /** Branch comparison for the same window: sales, payments, refunds, expenses per branch. */
  async branches(access: Access, q: ReportQuery) {
    const { from, to, fromDay, toDay } = this.bounds(q);
    const { branches } = await this.scope(access, q.branchId, (ctx) => Promise.resolve({ branches: ctx.branches }));
    const rows: {
      branchId: string; branchName: string; currency: string; orderCount: number;
      grossSales: string; netSales: string; paymentsReceived: string; refundsTotal: string;
      expensesApproved: string; estimatedGrossProfit: string;
    }[] = [];
    for (const b of branches) {
      rows.push(
        await this.scope(access, b.id, async ({ tx }) => {
          const kpis = await this.computeKpis(tx, access, [b.id], from, to);
          return {
            branchId: b.id,
            branchName: b.name,
            currency: b.currency,
            orderCount: kpis.orderCount,
            grossSales: kpis.grossSales,
            netSales: kpis.netSales,
            paymentsReceived: kpis.paymentsReceived,
            refundsTotal: kpis.refundsTotal,
            expensesApproved: kpis.expensesApproved,
            estimatedGrossProfit: kpis.estimatedGrossProfit,
          };
        }),
      );
    }
    return { range: { from: fromDay, to: toDay }, rows, meta: meta(1, rows.length || 1, rows.length) };
  }

  /**
   * Product profitability: order-item revenue minus recorded recipe consumption cost. Items
   * without consumption records are reported with costAvailable=false instead of a fake profit.
   */
  async products(access: Access, q: ReportQuery) {
    const { from, to, fromDay, toDay } = this.bounds(q);
    return this.scope(access, q.branchId, async ({ tx, branchIds }) => {
    const items = await tx.orderItem.findMany({
      where: {
        order: { cafeId: access.cafeId, branchId: { in: branchIds }, createdAt: { gte: from, lt: to }, deletedAt: null, status: LIVELY },
      },
      select: {
        productId: true,
        productNameSnapshot: true,
        subtotal: true,
        quantity: true,
        consumption: { select: { lines: { select: { totalCost: true } } } },
      },
    });
    const byProduct = new Map<string, { name: string; sales: Decimal; quantity: number; cost: Decimal; costedSales: Decimal }>();
    for (const item of items) {
      const row = byProduct.get(item.productId) ?? { name: item.productNameSnapshot, sales: new Decimal(0), quantity: 0, cost: new Decimal(0), costedSales: new Decimal(0) };
      row.sales = row.sales.add(dec(item.subtotal));
      row.quantity += item.quantity;
      if (item.consumption) {
        const cost = item.consumption.lines.reduce((s, l) => s.add(dec(l.totalCost)), new Decimal(0));
        row.cost = row.cost.add(cost);
        row.costedSales = row.costedSales.add(dec(item.subtotal));
      }
      byProduct.set(item.productId, row);
    }
    const rows = [...byProduct.entries()].map(([productId, r]) => {
      const costAvailable = r.costedSales.eq(r.sales);
      const profit = costAvailable ? r.sales.sub(r.cost) : null;
      return {
        productId,
        product: r.name,
        quantity: r.quantity,
        sales: r.sales.toFixed(2),
        cost: costAvailable ? r.cost.toFixed(2) : null,
        profit: profit ? profit.toFixed(2) : null,
        marginPct: costAvailable && r.sales.gt(0) ? profit!.div(r.sales).mul(100).toDecimalPlaces(1, ROUND_HALF_UP).toFixed(1) : null,
        costAvailable,
      };
    });
    rows.sort((a, b) => (b.profit ? Number(b.profit) : -1) - (a.profit ? Number(a.profit) : -1));
    const limited = rows.filter((r) => !r.costAvailable);
    return {
      range: { from: fromDay, to: toDay },
      rows,
      meta: meta(1, rows.length || 1, rows.length),
      ...(limited.length
        ? { limitation: `${limited.length} product(s) have no recorded recipe cost — profit shown only where consumption exists` }
        : {}),
    };
    });
  }

  /** Backend CSV export for any report kind (plus branches and products tables). */
  async exportCsv(access: Access, kind: string, q: ReportQuery): Promise<string> {
    if (kind === 'branches') {
      const res = await this.branches(access, q);
      const header = ['branch', 'currency', 'orders', 'grossSales', 'netSales', 'paymentsReceived', 'refunds', 'expenses', 'estimatedGrossProfit'];
      return toCsv(header, res.rows.map((r) => [r.branchName, r.currency, r.orderCount, r.grossSales, r.netSales, r.paymentsReceived, r.refundsTotal, r.expensesApproved, r.estimatedGrossProfit]));
    }
    if (kind === 'products') {
      const res = await this.products(access, q);
      const header = ['product', 'quantity', 'sales', 'cost', 'profit', 'marginPct', 'costAvailable'];
      return toCsv(header, res.rows.map((r) => [r.product, r.quantity, r.sales, r.cost ?? '', r.profit ?? '', r.marginPct ?? '', String(r.costAvailable)]));
    }
    const res = await this.report(access, kind, q);
    const rows: string[][] = [
      ['report', 'kind', res.kind],
      ['report', 'range', res.range.fromDay, res.range.toDay],
      ['kpis', 'orders', String(res.kpis.orderCount)],
      ['kpis', 'grossSales', res.kpis.grossSales],
      ['kpis', 'discounts', res.kpis.discounts],
      ['kpis', 'refunds', res.kpis.refundsTotal],
      ['kpis', 'netSales', res.kpis.netSales],
      ['kpis', 'paymentsReceived', res.kpis.paymentsReceived],
      ['kpis', 'outstanding', res.kpis.outstanding],
      ['kpis', 'expenses', res.kpis.expensesApproved],
      ['kpis', 'estimatedCogs', res.kpis.estimatedCogs],
      ['kpis', 'estimatedGrossProfit', res.kpis.estimatedGrossProfit],
      ['kpis', 'estimatedNetResult', res.kpis.estimatedNetResult],
      ['kpis', 'averageOrderValue', res.kpis.averageOrderValue],
      ['kpis', 'cashBalance', res.kpis.cashBalance],
      ...Object.entries(res.paymentsByMethod).map(([m, v]) => ['paymentMethod', m, v.total, String(v.count)]),
      ...res.expensesByCategory.map((c) => ['expenseCategory', c.category, c.total, String(c.count)]),
      ...res.trend.map((t) => ['trend', t.date, t.sales, t.payments, String(t.orders)]),
    ];
    return toCsv(['section', 'key', 'value1', 'value2'], rows);
  }

}
