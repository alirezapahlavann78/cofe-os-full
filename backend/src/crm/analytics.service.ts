import type { CrmAnalytics } from '@cafe/contracts';
import type { SegmentGroup } from '@cafe/contracts';
import { Injectable } from '@nestjs/common';
import type { OrderStatus } from '@prisma/client';

import type { Access } from '../finance/finance.policy';
import { allowedBranches } from '../finance/finance.policy';
import { FinanceRepository, dec, money, type Tx } from '../finance/finance.repository';

import type { AnalyticsQuery } from './crm.dto';
import { currentTiers, evalSegment, orderStatsByCustomer, type CustomerEvalRow } from './crm.repository';

const DAY_MS = 86400000;
const ACTIVE_WINDOW_DAYS = 90;
const NEVER_ORDERED_DAYS = 1_000_000;
const EVAL_CAP = 5000;

const LIMITATIONS = [
  `مشتریان فعال = کسانی که ۹۰ روز اخیر سفارش داشته‌اند (پنجره ${ACTIVE_WINDOW_DAYS} روزه).`,
  'نرخ تکرار خرید = مشتریان دو سفارش به بالا تقسیم بر مشتریان دارای حداقل یک سفارش.',
  'نرخ ماندگاری = مشتریانی که در هر دو دوره (فعلی و قبلی گزارش) سفارش داشته‌اند تقسیم بر مشتریان دوره قبلی.',
  'ارزش طول عمر مشتری = مجموع مبلغ سفارش‌های غیرلغوشده تمام مشتریان تقسیم بر تعداد کل مشتریان (میانگین، نه کوهورت).',
  'سهم مشارکت وفاداری = مشتریان دارای حداقل یک رویداد کسب امتیاز تقسیم بر کل مشتریان.',
  `محاسبه شرایط سگمنت‌ها حداکثر برای ${EVAL_CAP} مشتری اول (بر اساس تاریخ ثبت‌نام) انجام می‌شود.`,
  'رویدادهای روزانه جذب بر اساس تاریخ ثبت‌نام مشتری در بازه انتخابی دسته‌بندی می‌شوند.',
];

@Injectable()
export class AnalyticsService {
  constructor(private readonly repo: FinanceRepository) {}

  async report(access: Access, q: AnalyticsQuery): Promise<CrmAnalytics> {
    const to = q.dateTo ? new Date(`${q.dateTo}T23:59:59.999Z`) : new Date();
    const from = q.dateFrom ? new Date(`${q.dateFrom}T00:00:00.000Z`) : new Date(to.getTime() - 30 * DAY_MS);
    const spanMs = Math.max(to.getTime() - from.getTime(), DAY_MS);
    const prevFrom = new Date(from.getTime() - spanMs);
    const prevTo = new Date(from.getTime() - 1);

    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const cafeId = access.cafeId;

      /* ── Customer counts ─────────────────────────────────────────────────── */
      const totalCustomers = await tx.customer.count({ where: { cafeId } });
      const newCustomers = await tx.customer.count({
        where: { cafeId, createdAt: { gte: from, lte: to } },
      });

      const salesStatuses: { notIn: OrderStatus[] } = { notIn: ['CANCELLED', 'REJECTED'] };
      const allStats = await orderStatsByCustomer(tx, cafeId);
      let returningCustomers = 0;
      let neverOrdered = 0;
      let activeCustomers = 0;
      let inactiveCustomers = 0;
      const cutoff = Date.now() - ACTIVE_WINDOW_DAYS * DAY_MS;
      for (const stat of allStats.values()) {
        if (stat.orderCount >= 2) returningCustomers += 1;
        if (stat.lastOrderAt && stat.lastOrderAt.getTime() >= cutoff) activeCustomers += 1;
      }
      neverOrdered = totalCustomers - allStats.size;
      inactiveCustomers = Math.max(totalCustomers - activeCustomers, 0);

      /* ── Orders in range (AOV, CLV inputs, retention, trend inputs) ──────── */
      const rangeOrders = await tx.order.findMany({
        where: { cafeId, createdAt: { gte: from, lte: to }, deletedAt: null, status: salesStatuses },
        select: { total: true, customerId: true },
        take: 50000,
      });
      const rangeSum = rangeOrders.reduce((acc, o) => acc.add(money(o.total)), money(0));
      const aov = rangeOrders.length ? rangeSum.div(rangeOrders.length) : money(0);

      const lifetimeOrders = await tx.order.aggregate({
        where: { cafeId, deletedAt: null, status: salesStatuses },
        _sum: { total: true },
      });
      const lifetimeRevenue = money(lifetimeOrders._sum.total ?? 0);
      const clv = totalCustomers > 0 ? lifetimeRevenue.div(totalCustomers) : money(0);

      /* ── Retention: ordered in BOTH the previous and current window ──────── */
      const [prevCustomerIds, currCustomerIds] = await Promise.all([
        this.customerIdsIn(tx, cafeId, prevFrom, prevTo),
        this.customerIdsIn(tx, cafeId, from, to),
      ]);
      const retained = currCustomerIds.filter((id) => prevCustomerIds.includes(id)).length;
      const retention = prevCustomerIds.length ? retained / prevCustomerIds.length : 0;
      const withOrders = allStats.size;
      const repeatRate = withOrders ? returningCustomers / withOrders : 0;

      /* ── Loyalty aggregates ──────────────────────────────────────────────── */
      const [issued, redeemed, expired, accounts, balances] = await Promise.all([
        tx.loyaltyLedger.aggregate({ where: { cafeId, type: 'EARN' }, _sum: { points: true } }),
        tx.loyaltyLedger.aggregate({ where: { cafeId, type: 'REDEEM' }, _sum: { points: true } }),
        tx.loyaltyLedger.aggregate({ where: { cafeId, type: 'EXPIRE' }, _sum: { points: true } }),
        tx.loyaltyAccount.count({ where: { cafeId } }),
        tx.loyaltyAccount.aggregate({ where: { cafeId }, _sum: { balance: true } }),
      ]);
      const participantRows = await tx.loyaltyLedger.findMany({
        where: { cafeId, type: 'EARN' },
        distinct: ['customerId'],
        select: { customerId: true },
        take: 100000,
      });
      const participants = participantRows;
      const pointsIssued = Math.abs(issued._sum.points ?? 0);
      const pointsRedeemed = Math.abs(redeemed._sum.points ?? 0);
      const pointsExpired = Math.abs(expired._sum.points ?? 0);
      const pointsOutstanding = balances._sum.balance ?? 0;
      const loyaltyParticipation = totalCustomers ? participants.length / totalCustomers : 0;

      /* ── Tier & segment distribution ─────────────────────────────────────── */
      const tiers = await tx.membershipTier.findMany({ where: { cafeId }, orderBy: { sortOrder: 'asc' } });
      const tierMap = await currentTiers(tx, cafeId);
      const tierCounts = new Map<string, number>();
      for (const t of tiers) tierCounts.set(t.name, 0);
      let tiered = 0;
      for (const tier of tierMap.values()) {
        if (!tier) continue; // cleared or expired record → customer currently has no tier
        tiered += 1;
        tierCounts.set(tier.name, (tierCounts.get(tier.name) ?? 0) + 1);
      }
      const untiered = Math.max(totalCustomers - tiered, 0);
      const tierDistribution = [...tierCounts.entries()].map(([tier, count]) => ({ tier, count }));
      if (untiered > 0) tierDistribution.push({ tier: 'بدون سطح', count: untiered });

      const segmentRows = await tx.customerSegment.findMany({
        where: { cafeId, isActive: true },
        orderBy: { sortOrder: 'asc' },
      });
      const segmentDistribution = await this.segmentCounts(tx, cafeId, segmentRows);

      /* ── Top customers & acquisition trend ───────────────────────────────── */
      const topStats = [...allStats.entries()]
        .sort((a, b) => money(b[1].totalSpend).comparedTo(money(a[1].totalSpend)) ?? 0)
        .slice(0, 10);
      const topIds = topStats.map(([id]) => id);
      const topRows = topIds.length
        ? await tx.customer.findMany({ where: { cafeId, id: { in: topIds } }, select: { id: true, name: true } })
        : [];
      const nameById = new Map(topRows.map((r) => [r.id, r.name]));
      const topCustomers = topStats.map(([id, stat]) => ({
        id,
        name: nameById.get(id) ?? id,
        orderCount: stat.orderCount,
        totalSpend: money(stat.totalSpend).toFixed(2),
      }));

      const rangeCustomers = await tx.customer.findMany({
        where: { cafeId, createdAt: { gte: from, lte: to } },
        select: { createdAt: true },
        take: EVAL_CAP,
      });
      const trendMap = new Map<string, number>();
      for (const c of rangeCustomers) {
        const day = c.createdAt.toISOString().slice(0, 10);
        trendMap.set(day, (trendMap.get(day) ?? 0) + 1);
      }
      const acquisitionTrend = [...trendMap.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([day, count]) => ({ day, count }));

      return {
        range: { from: from.toISOString(), to: to.toISOString() },
        totals: {
          totalCustomers,
          newCustomers,
          returningCustomers,
          activeCustomers,
          inactiveCustomers,
          neverOrdered,
        },
        rates: {
          repeatPurchaseRate: dec(repeatRate.toFixed(4)).toFixed(2),
          retentionRate: dec(retention.toFixed(4)).toFixed(2),
          averageOrderValue: aov.toFixed(2),
          customerLifetimeValue: clv.toFixed(2),
          loyaltyParticipation: dec(loyaltyParticipation.toFixed(4)).toFixed(2),
        },
        loyalty: {
          pointsIssued,
          pointsRedeemed,
          pointsExpired,
          pointsOutstanding,
          accounts,
        },
        tierDistribution,
        segmentDistribution,
        topCustomers,
        acquisitionTrend,
        limitations: LIMITATIONS,
      };
    });
  }

  private async customerIdsIn(tx: Tx, cafeId: string, from: Date, to: Date): Promise<string[]> {
    const salesStatuses: { notIn: OrderStatus[] } = { notIn: ['CANCELLED', 'REJECTED'] };
    const rows = await tx.order.findMany({
      where: { cafeId, createdAt: { gte: from, lte: to }, deletedAt: null, status: salesStatuses },
      distinct: ['customerId'],
      select: { customerId: true },
      take: 20000,
    });
    return rows.map((r) => r.customerId).filter((id): id is string => !!id);
  }

  private async segmentCounts(
    tx: Tx,
    cafeId: string,
    segments: Array<{ id: string; name: string; conditions: unknown }>,
  ): Promise<Array<{ segment: string; count: number }>> {
    if (!segments.length) return [];
    const candidates = await tx.customer.findMany({
      where: { cafeId },
      select: { id: true, name: true, status: true, tags: true, createdAt: true },
      take: EVAL_CAP,
    });
    const ids = candidates.map((c) => c.id);
    const [stats, tiers, accounts] = await Promise.all([
      orderStatsByCustomer(tx, cafeId, ids),
      currentTiers(tx, cafeId, ids),
      tx.loyaltyAccount.findMany({ where: { cafeId, customerId: { in: ids } }, select: { customerId: true, balance: true } }),
    ]);
    const points = new Map(accounts.map((a) => [a.customerId, a.balance]));
    const now = Date.now();
    const rows: CustomerEvalRow[] = candidates.map((c) => {
      const stat = stats.get(c.id) ?? { orderCount: 0, totalSpend: '0.00', lastOrderAt: null };
      const spend = money(stat.totalSpend);
      const count = stat.orderCount;
      return {
        customerId: c.id,
        status: c.status,
        tags: c.tags,
        createdDays: Math.floor((now - c.createdAt.getTime()) / DAY_MS),
        totalOrders: count,
        totalSpend: spend.toFixed(2),
        lastOrderDays: stat.lastOrderAt ? Math.floor((now - stat.lastOrderAt.getTime()) / DAY_MS) : NEVER_ORDERED_DAYS,
        avgOrderValue: count ? spend.div(count).toFixed(2) : '0.00',
        tier: tiers.get(c.id)?.name ?? null,
        points: points.get(c.id) ?? 0,
      };
    });
    return segments.map((segment) => {
      const conditions = segment.conditions as SegmentGroup;
      const count = rows.filter((r) => evalSegment(conditions, r)).length;
      return { segment: segment.name, count };
    });
  }
}
