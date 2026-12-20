import type { LoyaltyAccountView, LoyaltyLedgerView, LoyaltySettingsView } from '@cafe/contracts';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import type { Access } from '../finance/finance.policy';
import { allowedBranches } from '../finance/finance.policy';
import { FinanceRepository, audit, dec, meta, money, type Tx } from '../finance/finance.repository';

import type { AdjustPointsDto, CrmPageQuery, ExpirePointsDto, LoyaltySettingsDto } from './crm.dto';
import {
  availablePoints,
  expireAccount,
  fifoConsume,
  idempotentCrm,
  lockAccount,
  pendingPoints,
  postLedger,
  qualifyTier,
  savepoint,
} from './crm.repository';

const INT_MAX = 2147483647;
const EXPIRE_BATCH_CAP = 500;

/** Payload the finance payment hook passes (never cash — points only). */
export interface PaymentEarnEvent {
  paymentId: string;
  orderId: string;
  amount: string;
}

export interface RefundReverseEvent {
  refundId: string;
  paymentId: string;
  paymentAmount: string;
}

@Injectable()
export class LoyaltyService {
  constructor(private readonly repo: FinanceRepository) {}

  /* ── Settings ───────────────────────────────────────────────────────────── */

  async getSettings(access: Access): Promise<LoyaltySettingsView> {
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const row = await tx.loyaltySettings.findUnique({ where: { cafeId: access.cafeId } });
      if (!row) {
        return {
          earnRate: '0.0000',
          pointValue: '0.0000',
          minPurchase: '0.00',
          maxEarnPerOrder: 0,
          pendingDays: 0,
          expiryDays: 0,
          updatedAt: new Date(0).toISOString(),
        };
      }
      return {
        earnRate: dec(row.earnRate).toFixed(4),
        pointValue: dec(row.pointValue).toFixed(4),
        minPurchase: money(row.minPurchase).toFixed(2),
        maxEarnPerOrder: row.maxEarnPerOrder,
        pendingDays: row.pendingDays,
        expiryDays: row.expiryDays,
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  }

  /** Manager-only upsert (no requestId — mirrors the finance settings contract). */
  async putSettings(access: Access, dto: LoyaltySettingsDto) {
    const data = {
      earnRate: money(dto.earnRate).toFixed(4),
      pointValue: dec(dto.pointValue).toFixed(4),
      minPurchase: money(dto.minPurchase).toFixed(2),
      maxEarnPerOrder: dto.maxEarnPerOrder,
      pendingDays: dto.pendingDays,
      expiryDays: dto.expiryDays,
    };
    await this.repo.tx(async (tx) => {
      await tx.loyaltySettings.upsert({
        where: { cafeId: access.cafeId },
        create: { cafeId: access.cafeId, ...data },
        update: data,
      });
      await audit(tx, {
        cafeId: access.cafeId,
        actorId: access.userId,
        action: 'loyalty.settings',
        entityType: 'LoyaltySettings',
        entityId: access.cafeId,
        after: data,
      });
    });
    return this.getSettings(access);
  }

  /* ── Finance hooks (run inside the payment/refund transaction) ──────────── */

  /**
   * Award points for a completed payment. No-op without settings or an attributed
   * customer; the ledger unique (cafeId, paymentId, EARN) makes a duplicate award
   * impossible even across races (contained in its own SAVEPOINT).
   */
  async onPaymentCompleted(tx: Tx, access: Access, e: PaymentEarnEvent): Promise<void> {
    const settings = await tx.loyaltySettings.findUnique({ where: { cafeId: access.cafeId } });
    if (!settings) return;
    const order = await tx.order.findUnique({
      where: { id: e.orderId, cafeId: access.cafeId },
      select: { customerId: true },
    });
    const customerId = order?.customerId;
    if (!customerId) return;
    const amount = money(e.amount);
    if (amount.lt(money(settings.minPurchase))) return;
    let points = amount.mul(dec(settings.earnRate)).floor().toNumber();
    if (!Number.isFinite(points) || points <= 0) return;
    if (settings.maxEarnPerOrder > 0 && points > settings.maxEarnPerOrder) points = settings.maxEarnPerOrder;
    if (points > INT_MAX) points = INT_MAX;

    const account = await lockAccount(tx, access.cafeId, customerId);
    const now = new Date();
    const availableAt = settings.pendingDays > 0 ? new Date(now.getTime() + settings.pendingDays * 86400000) : now;
    const expiresAt = settings.expiryDays > 0 ? new Date(availableAt.getTime() + settings.expiryDays * 86400000) : null;
    const posted = await savepoint(tx, () =>
      postLedger(tx, account, {
        cafeId: access.cafeId,
        customerId,
        type: 'EARN',
        points,
        reason: 'purchase',
        paymentId: e.paymentId,
        orderId: e.orderId,
        availableAt,
        expiresAt,
        actorId: access.userId,
      }),
    );
    if (posted) await qualifyTier(tx, access.cafeId, customerId, access.userId);
  }

  /**
   * Reverse the eligible points of a refunded payment proportionally:
   * floor(earn × cumulativeRefunded / paymentAmount), capped at the entry's
   * un-consumed remainder — partial refunds accumulate without drift and points
   * already spent can never be taken back below zero.
   */
  async onRefundCompleted(tx: Tx, access: Access, e: RefundReverseEvent): Promise<void> {
    const earn = await tx.loyaltyLedger.findFirst({
      where: { cafeId: access.cafeId, paymentId: e.paymentId, type: 'EARN' },
    });
    if (!earn) return;
    const paymentAmount = money(e.paymentAmount);
    if (paymentAmount.lte(0)) return;
    const completed = await tx.refund.aggregate({
      where: { cafeId: access.cafeId, paymentId: e.paymentId, status: 'COMPLETED' },
      _sum: { amount: true },
    });
    const refunded = money(completed._sum.amount ?? 0);
    const target = dec(earn.points).mul(refunded).div(paymentAmount).floor().toNumber();
    const priorRows = await tx.loyaltyLedger.aggregate({
      where: { sourceLedgerId: earn.id, type: 'REVERSE' },
      _sum: { points: true },
    });
    // REVERSE children carry negative points; prior reversals are their magnitude.
    const prior = Math.abs(priorRows._sum.points ?? 0);
    let delta = target - prior;
    if (delta <= 0) return;
    const remaining = earn.points - prior;
    if (delta > remaining) delta = remaining;
    if (delta <= 0) return;

    const account = await lockAccount(tx, earn.cafeId, earn.customerId);
    const posted = await savepoint(tx, () =>
      postLedger(tx, account, {
        cafeId: earn.cafeId,
        customerId: earn.customerId,
        type: 'REVERSE',
        points: -delta,
        reason: 'refund reversal',
        refundId: e.refundId,
        paymentId: e.paymentId,
        orderId: earn.orderId,
        sourceLedgerId: earn.id,
        actorId: access.userId,
      }),
    );
    if (posted) await qualifyTier(tx, earn.cafeId, earn.customerId, access.userId);
  }

  /* ── Reads ──────────────────────────────────────────────────────────────── */

  async account(access: Access, customerId: string): Promise<LoyaltyAccountView> {
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const customer = await tx.customer.findFirst({
        where: { id: customerId, cafeId: access.cafeId },
        select: { id: true, name: true },
      });
      if (!customer) throw new NotFoundException('CUSTOMER_NOT_FOUND');
      const acc = await tx.loyaltyAccount.findUnique({
        where: { customerId_cafeId: { customerId, cafeId: access.cafeId } },
      });
      const balance = acc?.balance ?? 0;
      const pending = acc ? await pendingPoints(tx, { ...acc }) : 0;
      return {
        customerId,
        customerName: customer.name,
        balance,
        available: balance - pending,
        pending,
        earnedTotal: acc?.earnedTotal ?? 0,
        redeemedTotal: acc?.redeemedTotal ?? 0,
        expiredTotal: acc?.expiredTotal ?? 0,
        reversedTotal: acc?.reversedTotal ?? 0,
      };
    });
  }

  async accounts(access: Access, q: CrmPageQuery) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const where = { cafeId: access.cafeId };
      const total = await tx.loyaltyAccount.count({ where });
      const rows = await tx.loyaltyAccount.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { customer: { select: { name: true } } },
      });
      const data: LoyaltyAccountView[] = [];
      for (const acc of rows) {
        const pending = await pendingPoints(tx, acc);
        data.push({
          customerId: acc.customerId,
          customerName: acc.customer.name,
          balance: acc.balance,
          available: acc.balance - pending,
          pending,
          earnedTotal: acc.earnedTotal,
          redeemedTotal: acc.redeemedTotal,
          expiredTotal: acc.expiredTotal,
          reversedTotal: acc.reversedTotal,
        });
      }
      return { data, meta: meta(page, limit, total) };
    });
  }

  async ledger(access: Access, q: CrmPageQuery & { customerId?: string; type?: string }) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const where: Record<string, unknown> = { cafeId: access.cafeId };
      if (q.customerId) where.customerId = q.customerId;
      if (q.type && q.type !== 'all') where.type = q.type;
      const total = await tx.loyaltyLedger.count({ where });
      const rows = await tx.loyaltyLedger.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      });
      const names = new Map<string, string>();
      const customerIds = [...new Set(rows.map((r) => r.customerId))];
      if (customerIds.length) {
        const customers = await tx.customer.findMany({
          where: { cafeId: access.cafeId, id: { in: customerIds } },
          select: { id: true, name: true },
        });
        for (const c of customers) names.set(c.id, c.name);
      }
      const data: LoyaltyLedgerView[] = rows.map((r) => ({
        id: r.id,
        customerId: r.customerId,
        customerName: names.get(r.customerId) ?? r.customerId,
        type: r.type,
        points: r.points,
        balanceAfter: r.balanceAfter,
        reason: r.reason,
        availableAt: r.availableAt.toISOString(),
        expiresAt: r.expiresAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      }));
      return { data, meta: meta(page, limit, total) };
    });
  }

  /* ── Writes ─────────────────────────────────────────────────────────────── */

  /** Manager-authorized manual adjustment; negatives consume FIFO and cannot overdraw. */
  async adjust(access: Access, dto: AdjustPointsDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, dto, 'loyalty.adjust', async () => {
        if (dto.points === 0) throw new BadRequestException('POINTS_INVALID');
        const customer = await tx.customer.findFirst({
          where: { id: dto.customerId, cafeId: access.cafeId },
          select: { id: true },
        });
        if (!customer) throw new NotFoundException('CUSTOMER_NOT_FOUND');
        const account = await lockAccount(tx, access.cafeId, dto.customerId);
        await expireAccount(tx, account);
        if (dto.points > 0) {
          const settings = await tx.loyaltySettings.findUnique({ where: { cafeId: access.cafeId } });
          const now = new Date();
          const expiresAt =
            settings && settings.expiryDays > 0 ? new Date(now.getTime() + settings.expiryDays * 86400000) : null;
          await postLedger(tx, account, {
            cafeId: access.cafeId,
            customerId: dto.customerId,
            type: 'ADJUST',
            points: dto.points,
            reason: dto.reason,
            actorId: access.userId,
            requestId: dto.requestId,
            expiresAt,
          });
        } else {
          const slices = await fifoConsume(tx, account, Math.abs(dto.points));
          for (const slice of slices) {
            await postLedger(tx, account, {
              cafeId: access.cafeId,
              customerId: dto.customerId,
              type: 'ADJUST',
              points: -slice.portion,
              reason: dto.reason,
              sourceLedgerId: slice.sourceId,
              actorId: access.userId,
              requestId: dto.requestId,
            });
          }
        }
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'loyalty.adjust',
          entityType: 'LoyaltyAccount',
          entityId: account.id,
          after: { customerId: dto.customerId, points: dto.points, reason: dto.reason },
          requestId: dto.requestId,
        });
        return account.id;
      }),
    );
    return { ...(await this.account(access, dto.customerId)), replay: result.replay };
  }

  /** Manager batch-expiry pass over every account holding expired entries. */
  async expireBatch(access: Access, dto: ExpirePointsDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, dto, 'loyalty.expire', async () => {
        const now = new Date();
        const withExpired = await tx.loyaltyLedger.findMany({
          where: {
            cafeId: access.cafeId,
            type: { in: ['EARN', 'ADJUST'] },
            points: { gt: 0 },
            availableAt: { lte: now },
            expiresAt: { lte: now },
          },
          distinct: ['accountId'],
          select: { accountId: true, customerId: true },
          take: EXPIRE_BATCH_CAP,
        });
        let points = 0;
        for (const row of withExpired) {
          const account = await lockAccount(tx, access.cafeId, row.customerId);
          points += await expireAccount(tx, account);
        }
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'loyalty.expire',
          entityType: 'LoyaltyAccount',
          entityId: access.cafeId,
          after: { accounts: withExpired.length, points },
          requestId: dto.requestId,
        });
        return `expire:${withExpired.length}:${points}`;
      }),
    );
    return { accounts: result.id.split(':')[1] ?? '0', points: Number(result.id.split(':')[2] ?? 0), replay: result.replay };
  }

  /** Points available to spend right now (pending excluded). */
  async available(access: Access, customerId: string): Promise<number> {
    return this.repo.tx(async (tx) => {
      const acc = await tx.loyaltyAccount.findUnique({
        where: { customerId_cafeId: { customerId, cafeId: access.cafeId } },
      });
      if (!acc) return 0;
      return availablePoints(tx, acc);
    });
  }
}
