import type { CustomerOrderView, CustomerView, SegmentGroup, TierHistoryView } from '@cafe/contracts';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import type { Access } from '../finance/finance.policy';
import { allowedBranches, isManager } from '../finance/finance.policy';
import { FinanceRepository, audit, meta, money, type Tx } from '../finance/finance.repository';

import type { CrmPageQuery, CustomerDto, CustomerStatusDto, ManualTierDto } from './crm.dto';
import {
  currentTiers,
  evalSegment,
  idempotentCrm,
  orderStatsByCustomer,
  validateSegmentTree,
  type CustomerEvalRow,
  type CustomerStatRow,
} from './crm.repository';

const NEVER_ORDERED_DAYS = 1_000_000;
const SEGMENT_EVAL_CAP = 5000;

interface CustomerRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string;
  tags: string[];
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class CustomersService {
  constructor(private readonly repo: FinanceRepository) {}

  private async assertCustomer(tx: Tx, cafeId: string, id: string) {
    const customer = await tx.customer.findFirst({ where: { id, cafeId } });
    if (!customer) throw new NotFoundException('CUSTOMER_NOT_FOUND');
    return customer;
  }

  /** Paged directory with real order statistics, search and advanced filters. */
  async list(access: Access, q: CrmPageQuery) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const search = q.search?.trim();
      const base: Record<string, unknown> = { cafeId: access.cafeId };
      if (q.status && q.status !== 'all') base.status = q.status;
      if (q.tag) base.tags = { has: q.tag };
      if (search) {
        base.OR = [
          { name: { contains: search, mode: 'insensitive' as const } },
          { phone: { contains: search, mode: 'insensitive' as const } },
          { email: { contains: search, mode: 'insensitive' as const } },
        ];
      }

      let segmentWhere: string[] | null = null;
      if (q.segmentId) {
        const segment = await tx.customerSegment.findFirst({ where: { id: q.segmentId, cafeId: access.cafeId } });
        if (!segment) throw new NotFoundException('SEGMENT_NOT_FOUND');
        segmentWhere = await this.segmentMembers(tx, access.cafeId, segment.conditions as unknown as SegmentGroup);
        if (segmentWhere.length === 0) {
          return { data: [], meta: meta(page, limit, 0) };
        }
        base.id = { in: segmentWhere };
      }

      const total = await tx.customer.count({ where: base });
      const sort = q.sort ?? 'recent';
      let rows: CustomerRow[];
      if (sort === 'totalOrders' || sort === 'totalSpend') {
        // Sorting by derived statistics needs the whole matched set (bounded).
        const all = await tx.customer.findMany({
          where: base,
          select: { id: true, name: true, phone: true, email: true, notes: true, tags: true, status: true, createdAt: true, updatedAt: true },
          take: SEGMENT_EVAL_CAP,
        });
        const stats = await orderStatsByCustomer(
          tx,
          access.cafeId,
          all.map((c) => c.id),
        );
        const sorted = all.sort((a, b) => {
          const sa = stats.get(a.id);
          const sb = stats.get(b.id);
          if (sort === 'totalOrders') return (sb?.orderCount ?? 0) - (sa?.orderCount ?? 0);
          return money(sb?.totalSpend ?? 0).comparedTo(money(sa?.totalSpend ?? 0)) ?? 0;
        });
        rows = sorted.slice((page - 1) * limit, page * limit);
      } else {
        rows = await tx.customer.findMany({
          where: base,
          orderBy: sort === 'name' ? [{ name: 'asc' }] : [{ createdAt: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
        });
      }

      const data = await this.withStats(tx, access.cafeId, rows);
      return { data, meta: meta(page, limit, total) };
    });
  }

  /** Attach order statistics, points balance and current tier to a page of customers. */
  private async withStats(tx: Tx, cafeId: string, rows: CustomerRow[]): Promise<CustomerView[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const [stats, tiers, accounts] = await Promise.all([
      orderStatsByCustomer(tx, cafeId, ids),
      currentTiers(tx, cafeId, ids),
      tx.loyaltyAccount.findMany({ where: { cafeId, customerId: { in: ids } }, select: { customerId: true, balance: true } }),
    ]);
    const points = new Map(accounts.map((a) => [a.customerId, a.balance]));
    return rows.map((r) => {
      const stat = stats.get(r.id);
      const spend = money(stat?.totalSpend ?? 0);
      const count = stat?.orderCount ?? 0;
      return {
        id: r.id,
        name: r.name,
        phone: r.phone,
        email: r.email,
        notes: r.notes,
        tags: r.tags,
        status: r.status as CustomerView['status'],
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        stats: {
          orderCount: count,
          totalSpend: spend.toFixed(2),
          averageOrderValue: count ? spend.div(count).toFixed(2) : '0.00',
          lastOrderAt: stat?.lastOrderAt?.toISOString() ?? null,
          registeredAt: r.createdAt.toISOString(),
          favoriteProductName: null,
          preferredBranchName: null,
        },
        pointsBalance: points.get(r.id) ?? 0,
        tierName: tiers.get(r.id)?.name ?? null,
      };
    });
  }

  async get(access: Access, id: string) {
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const customer = await this.assertCustomer(tx, access.cafeId, id);
      const [view] = await this.withStats(tx, access.cafeId, [customer]);
      const [favorite, branches] = await Promise.all([
        tx.orderItem.groupBy({
          by: ['productNameSnapshot'],
          where: {
            order: { cafeId: access.cafeId, customerId: id, deletedAt: null },
          },
          _sum: { quantity: true },
          orderBy: { _sum: { quantity: 'desc' } },
          take: 1,
        }),
        tx.order.groupBy({
          by: ['branchId'],
          where: { cafeId: access.cafeId, customerId: id, branchId: { not: null }, deletedAt: null },
          _count: { _all: true },
          orderBy: { _count: { branchId: 'desc' } },
          take: 1,
        }),
      ]);
      view.stats.favoriteProductName = favorite[0]?.productNameSnapshot ?? null;
      const branchId = branches[0]?.branchId;
      if (branchId) {
        const branch = await tx.branch.findFirst({
          where: { id: branchId, cafeId: access.cafeId },
          select: { name: true },
        });
        view.stats.preferredBranchName = branch?.name ?? null;
      }
      return view;
    });
  }

  async create(access: Access, dto: CustomerDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, dto, 'customer.create', async () => {
        const phone = dto.phone?.trim() || null;
        const customer = await tx.customer
          .create({
            data: {
              cafeId: access.cafeId,
              name: dto.name.trim(),
              phone,
              email: dto.email?.trim() || null,
              notes: dto.notes ?? '',
              tags: dto.tags ?? [],
            },
          })
          .catch((e: unknown) => {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
              throw new ConflictException('CUSTOMER_PHONE_EXISTS');
            }
            throw e;
          });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'customer.create',
          entityType: 'Customer',
          entityId: customer.id,
          after: { name: customer.name, phone: customer.phone, tags: customer.tags },
          requestId: dto.requestId,
        });
        return customer.id;
      }),
    );
    return { ...(await this.get(access, result.id)), replay: result.replay };
  }

  async update(access: Access, id: string, dto: CustomerDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, { ...dto, customerId: id }, 'customer.update', async () => {
        const before = await this.assertCustomer(tx, access.cafeId, id);
        const phone = dto.phone?.trim() || null;
        const customer = await tx.customer
          .update({
            where: { id },
            data: {
              name: dto.name.trim(),
              phone,
              email: dto.email?.trim() || null,
              notes: dto.notes ?? before.notes,
              tags: dto.tags ?? before.tags,
            },
          })
          .catch((e: unknown) => {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
              throw new ConflictException('CUSTOMER_PHONE_EXISTS');
            }
            throw e;
          });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'customer.update',
          entityType: 'Customer',
          entityId: id,
          before: { name: before.name, phone: before.phone, email: before.email, tags: before.tags, status: before.status },
          after: { name: customer.name, phone: customer.phone, email: customer.email, tags: customer.tags },
          requestId: dto.requestId,
        });
        return id;
      }),
    );
    return { ...(await this.get(access, id)), replay: result.replay };
  }

  /** Activation/deactivation (manager only, enforced by the controller guard). */
  async setStatus(access: Access, id: string, dto: CustomerStatusDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, { ...dto, customerId: id }, 'customer.status', async () => {
        const before = await this.assertCustomer(tx, access.cafeId, id);
        await tx.customer.update({ where: { id }, data: { status: dto.status } });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'customer.status',
          entityType: 'Customer',
          entityId: id,
          before: { status: before.status },
          after: { status: dto.status },
          requestId: dto.requestId,
        });
        return id;
      }),
    );
    return { ...(await this.get(access, id)), replay: result.replay };
  }

  /**
   * Complete order history for one customer: operational status, channel, branch,
   * items, totals, payment state and refunds — all read from the existing Order and
   * Finance tables (no duplicate order or payment records are ever created here).
   */
  async orders(access: Access, id: string, q: CrmPageQuery) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    return this.repo.tx(async (tx) => {
      const visible = await allowedBranches(tx, access);
      await this.assertCustomer(tx, access.cafeId, id);
      // Branch-scoped visibility: restricted staff only see their branches' orders
      // (branch-less orders stay visible); managers see everything.
      const where = {
        cafeId: access.cafeId,
        customerId: id,
        deletedAt: null,
        ...(isManager(access)
          ? {}
          : { OR: [{ branchId: { in: visible.map((b) => b.id) } }, { branchId: null }] }),
      };
      const total = await tx.order.count({ where });
      const rows = await tx.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          items: { select: { id: true, productNameSnapshot: true, quantity: true, unitPriceSnapshot: true, subtotal: true } },
          branch: { select: { name: true } },
        },
      });
      const refunds = await tx.refund.findMany({
        where: { cafeId: access.cafeId, orderId: { in: rows.map((r) => r.id) } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, orderId: true, amount: true, status: true, reason: true, createdAt: true },
      });
      const byOrder = new Map<string, CustomerOrderView['refunds']>();
      for (const r of refunds) {
        const list = byOrder.get(r.orderId) ?? [];
        list.push({
          id: r.id,
          amount: money(r.amount).toFixed(2),
          status: r.status,
          reason: r.reason,
          createdAt: r.createdAt.toISOString(),
        });
        byOrder.set(r.orderId, list);
      }
      const data: CustomerOrderView[] = rows.map((r) => ({
        id: r.id,
        status: r.status,
        channel: r.channel ?? null,
        branchName: r.branch?.name ?? null,
        createdAt: r.createdAt.toISOString(),
        total: money(r.total).toFixed(2),
        currency: r.currency,
        paymentStatus: r.paymentStatus,
        paidAmount: money(r.paidAmount).toFixed(2),
        refundedAmount: money(r.refundedAmount).toFixed(2),
        refunds: byOrder.get(r.id) ?? [],
        items: r.items.map((i) => ({
          id: i.id,
          productName: i.productNameSnapshot,
          quantity: i.quantity,
          unitPrice: money(i.unitPriceSnapshot).toFixed(2),
          subtotal: money(i.subtotal).toFixed(2),
        })),
      }));
      return { data, meta: meta(page, limit, total) };
    });
  }

  async tierHistory(access: Access, id: string) {
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      await this.assertCustomer(tx, access.cafeId, id);
      const rows = await tx.customerTierHistory.findMany({
        where: { cafeId: access.cafeId, customerId: id },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { fromTier: { select: { name: true } }, toTier: { select: { name: true } } },
      });
      const data: TierHistoryView[] = rows.map((r) => ({
        id: r.id,
        fromTierName: r.fromTier?.name ?? null,
        toTierName: r.toTier?.name ?? null,
        reason: r.reason,
        validUntil: r.validUntil?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      }));
      return { data, meta: meta(1, 100, data.length) };
    });
  }

  /**
   * Manager assignment of a membership tier. Recorded as a MANUAL history row; the
   * next automatic qualification recomputes from real statistics and corrects it.
   */
  async setTier(access: Access, id: string, dto: ManualTierDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, { ...dto, customerId: id }, 'customer.tier', async () => {
        await this.assertCustomer(tx, access.cafeId, id);
        let toTierId: string | null = dto.tierId ?? null;
        if (toTierId) {
          const tier = await tx.membershipTier.findFirst({ where: { id: toTierId, cafeId: access.cafeId } });
          if (!tier) throw new NotFoundException('TIER_NOT_FOUND');
        } else {
          toTierId = null;
        }
        const current = (await currentTiers(tx, access.cafeId, [id])).get(id) ?? null;
        if ((current?.tierId ?? null) === toTierId) return id;
        await tx.customerTierHistory.create({
          data: {
            cafeId: access.cafeId,
            customerId: id,
            fromTierId: current?.tierId ?? null,
            toTierId,
            reason: 'MANUAL',
            validUntil: null,
            actorId: access.userId,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'customer.tier',
          entityType: 'Customer',
          entityId: id,
          before: { tierId: current?.tierId ?? null },
          after: { tierId: toTierId },
          requestId: dto.requestId,
        });
        return id;
      }),
    );
    return { ...(await this.get(access, id)), replay: result.replay };
  }

  /**
   * Resolve every member of a segment against real DB statistics. The candidate set
   * is bounded (SEGMENT_EVAL_CAP) — documented as a limitation for very large cafes.
   */
  private async segmentMembers(tx: Tx, cafeId: string, conditions: SegmentGroup): Promise<string[]> {
    validateSegmentTree(conditions);
    const candidates = await tx.customer.findMany({
      where: { cafeId },
      select: { id: true, name: true, status: true, tags: true, createdAt: true },
      take: SEGMENT_EVAL_CAP,
    });
    if (!candidates.length) return [];
    const ids = candidates.map((c) => c.id);
    const [stats, tiers, accounts] = await Promise.all([
      orderStatsByCustomer(tx, cafeId, ids),
      currentTiers(tx, cafeId, ids),
      tx.loyaltyAccount.findMany({ where: { cafeId, customerId: { in: ids } }, select: { customerId: true, balance: true } }),
    ]);
    const points = new Map(accounts.map((a) => [a.customerId, a.balance]));
    const now = Date.now();
    const rows: CustomerEvalRow[] = candidates.map((c) => {
      const stat: CustomerStatRow = stats.get(c.id) ?? { orderCount: 0, totalSpend: '0.00', lastOrderAt: null };
      const spend = money(stat.totalSpend);
      const count = stat.orderCount;
      return {
        customerId: c.id,
        status: c.status,
        tags: c.tags,
        createdDays: Math.floor((now - c.createdAt.getTime()) / 86400000),
        totalOrders: count,
        totalSpend: spend.toFixed(2),
        lastOrderDays: stat.lastOrderAt ? Math.floor((now - stat.lastOrderAt.getTime()) / 86400000) : NEVER_ORDERED_DAYS,
        avgOrderValue: count ? spend.div(count).toFixed(2) : '0.00',
        tier: tiers.get(c.id)?.name ?? null,
        points: points.get(c.id) ?? 0,
      };
    });
    return rows.filter((r) => evalSegment(conditions, r)).map((r) => r.customerId);
  }

  /** Public member list for a segment (also used by the segment detail page). */
  async segmentPreview(access: Access, segmentId: string, q: CrmPageQuery) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const segment = await tx.customerSegment.findFirst({ where: { id: segmentId, cafeId: access.cafeId } });
      if (!segment) throw new NotFoundException('SEGMENT_NOT_FOUND');
      const memberIds = await this.segmentMembers(tx, access.cafeId, segment.conditions as unknown as SegmentGroup);
      const total = memberIds.length;
      const pageIds = memberIds.slice((page - 1) * limit, page * limit);
      if (!pageIds.length) return { data: [], meta: meta(page, limit, total) };
      const rows = await tx.customer.findMany({
        where: { id: { in: pageIds } },
        orderBy: { createdAt: 'desc' },
      });
      // preserve evaluation order (by recency inside the page)
      const byId = new Map<string, CustomerRow>(rows.map((r) => [r.id, r as CustomerRow]));
      const ordered = pageIds.map((i) => byId.get(i)).filter((r): r is CustomerRow => !!r);
      return { data: await this.withStats(tx, access.cafeId, ordered), meta: meta(page, limit, total) };
    });
  }

  /** Segment statistics for the CRM pages (real counts, evaluated server-side). */
  async segmentStats(access: Access, segmentId: string) {
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const segment = await tx.customerSegment.findFirst({ where: { id: segmentId, cafeId: access.cafeId } });
      if (!segment) throw new NotFoundException('SEGMENT_NOT_FOUND');
      const memberCount = (await this.segmentMembers(tx, access.cafeId, segment.conditions as unknown as SegmentGroup)).length;
      const totalCustomers = await tx.customer.count({ where: { cafeId: access.cafeId } });
      return { memberCount, totalCustomers };
    });
  }
}
