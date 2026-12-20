import type { RedemptionView, RewardView } from '@cafe/contracts';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type { Access } from '../finance/finance.policy';
import { allowedBranches } from '../finance/finance.policy';
import { FinanceRepository, audit, meta } from '../finance/finance.repository';

import type { CrmPageQuery, RedemptionCancelDto, RedemptionCreateDto, RewardDto, RewardStatusDto } from './crm.dto';
import {
  availablePoints,
  expireAccount,
  fifoConsume,
  idempotentCrm,
  lockAccount,
  postLedger,
} from './crm.repository';

@Injectable()
export class RewardsService {
  constructor(private readonly repo: FinanceRepository) {}

  /* ── Catalog ────────────────────────────────────────────────────────────── */

  async listRewards(access: Access): Promise<{ data: RewardView[] }> {
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const rows = await tx.reward.findMany({
        where: { cafeId: access.cafeId },
        orderBy: [{ requiredPoints: 'asc' }, { createdAt: 'asc' }],
        include: { _count: { select: { redemptions: { where: { status: 'COMPLETED' } } } } },
      });
      return { data: rows.map(toRewardView) };
    });
  }

  async createReward(access: Access, dto: RewardDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, dto, 'reward.create', async () => {
        const row = await tx.reward.create({
          data: {
            cafeId: access.cafeId,
            name: dto.name.trim(),
            description: dto.description ?? '',
            requiredPoints: dto.requiredPoints,
            stock: dto.stock ?? null,
            isActive: dto.isActive ?? true,
            expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'reward.create',
          entityType: 'Reward',
          entityId: row.id,
          after: { name: row.name, requiredPoints: row.requiredPoints, stock: row.stock },
          requestId: dto.requestId,
        });
        return row.id;
      }),
    );
    return { ...(await this.byId(access, result.id)), replay: result.replay };
  }

  async updateReward(access: Access, id: string, dto: RewardDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, { ...dto, rewardId: id }, 'reward.update', async () => {
        const before = await tx.reward.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!before) throw new NotFoundException('REWARD_NOT_FOUND');
        await tx.reward.update({
          where: { id },
          data: {
            name: dto.name.trim(),
            description: dto.description ?? before.description,
            requiredPoints: dto.requiredPoints,
            ...(dto.stock !== undefined ? { stock: dto.stock } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
            expiresAt: dto.expiresAt !== undefined ? (dto.expiresAt ? new Date(dto.expiresAt) : null) : before.expiresAt,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'reward.update',
          entityType: 'Reward',
          entityId: id,
          before: { name: before.name, requiredPoints: before.requiredPoints, stock: before.stock, isActive: before.isActive },
          after: { name: dto.name, requiredPoints: dto.requiredPoints, isActive: dto.isActive ?? before.isActive },
          requestId: dto.requestId,
        });
        return id;
      }),
    );
    return { ...(await this.byId(access, id)), replay: result.replay };
  }

  async setRewardStatus(access: Access, id: string, dto: RewardStatusDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, { ...dto, rewardId: id }, 'reward.status', async () => {
        const before = await tx.reward.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!before) throw new NotFoundException('REWARD_NOT_FOUND');
        await tx.reward.update({ where: { id }, data: { isActive: dto.isActive } });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'reward.status',
          entityType: 'Reward',
          entityId: id,
          before: { isActive: before.isActive },
          after: { isActive: dto.isActive },
          requestId: dto.requestId,
        });
        return id;
      }),
    );
    return { ...(await this.byId(access, id)), replay: result.replay };
  }

  private async byId(access: Access, id: string): Promise<RewardView> {
    return this.repo.tx(async (tx) => {
      const row = await tx.reward.findFirst({
        where: { id, cafeId: access.cafeId },
        include: { _count: { select: { redemptions: { where: { status: 'COMPLETED' } } } } },
      });
      if (!row) throw new NotFoundException('REWARD_NOT_FOUND');
      return toRewardView(row);
    });
  }

  /* ── Redemption ─────────────────────────────────────────────────────────── */

  /**
   * Redeem a reward for a customer: validates the catalog entry and availability,
   * spends points FIFO (immutable REDEEM children), decrements stock atomically.
   * Points are not money — no payment or financial record is touched.
   */
  async redeem(access: Access, dto: RedemptionCreateDto): Promise<RedemptionView & { replay: boolean }> {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, dto, 'reward.redeem', async () => {
        const customer = await tx.customer.findFirst({
          where: { id: dto.customerId, cafeId: access.cafeId, status: 'ACTIVE' },
          select: { id: true },
        });
        if (!customer) throw new NotFoundException('CUSTOMER_NOT_FOUND');
        const reward = await tx.reward.findFirst({ where: { id: dto.rewardId, cafeId: access.cafeId } });
        if (!reward) throw new NotFoundException('REWARD_NOT_FOUND');
        if (!reward.isActive) throw new ConflictException('REWARD_INACTIVE');
        if (reward.expiresAt && reward.expiresAt <= new Date()) throw new ConflictException('REWARD_EXPIRED');

        const account = await lockAccount(tx, access.cafeId, dto.customerId);
        await expireAccount(tx, account); // settle expired entries before spending
        const spendable = await availablePoints(tx, account);
        if (spendable < reward.requiredPoints) throw new ConflictException('POINTS_INSUFFICIENT');

        // Stock: conditional atomic decrement (null stock = unlimited).
        if (reward.stock !== null) {
          const claimed = await tx.reward.updateMany({
            where: { id: reward.id, stock: { gt: 0 } },
            data: { stock: { decrement: 1 } },
          });
          if (claimed.count === 0) throw new ConflictException('REWARD_OUT_OF_STOCK');
        }

        const slices = await fifoConsume(tx, account, reward.requiredPoints);
        const redemption = await tx.rewardRedemption.create({
          data: {
            cafeId: access.cafeId,
            customerId: dto.customerId,
            rewardId: reward.id,
            rewardName: reward.name,
            pointsSpent: reward.requiredPoints,
            actorId: access.userId,
            requestId: dto.requestId,
          },
        });
        for (const slice of slices) {
          await postLedger(tx, account, {
            cafeId: access.cafeId,
            customerId: dto.customerId,
            type: 'REDEEM',
            points: -slice.portion,
            reason: `reward ${reward.name}`,
            redemptionId: redemption.id,
            sourceLedgerId: slice.sourceId,
            actorId: access.userId,
            requestId: dto.requestId,
          });
        }
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'reward.redeem',
          entityType: 'RewardRedemption',
          entityId: redemption.id,
          after: { customerId: dto.customerId, rewardId: reward.id, points: reward.requiredPoints },
          requestId: dto.requestId,
        });
        return redemption.id;
      }),
    );
    return { ...(await this.redemptionById(access, result.id)), replay: result.replay };
  }

  /** Cancellation restores the spent points (FIFO in reverse of the redeem slices). */
  async cancelRedemption(access: Access, id: string, dto: RedemptionCancelDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, { ...dto, redemptionId: id }, 'redemption.cancel', async () => {
        const redemption = await tx.rewardRedemption.findFirst({
          where: { id, cafeId: access.cafeId },
          include: { reward: { select: { stock: true } } },
        });
        if (!redemption) throw new NotFoundException('REDEMPTION_NOT_FOUND');
        if (redemption.status !== 'COMPLETED') throw new ConflictException('REDEMPTION_NOT_ACTIVE');

        const account = await lockAccount(tx, access.cafeId, redemption.customerId);
        const slices = await tx.loyaltyLedger.findMany({
          where: { redemptionId: redemption.id, type: 'REDEEM' },
          select: { points: true, sourceLedgerId: true },
        });
        for (const slice of slices) {
          const portion = Math.abs(slice.points);
          if (portion <= 0) continue;
          await postLedger(tx, account, {
            cafeId: access.cafeId,
            customerId: redemption.customerId,
            type: 'ADJUST',
            points: portion,
            reason: 'redemption cancelled',
            redemptionId: redemption.id,
            sourceLedgerId: slice.sourceLedgerId,
            actorId: access.userId,
            requestId: dto.requestId,
          });
        }
        if (redemption.reward.stock !== null) {
          await tx.reward.update({ where: { id: redemption.rewardId }, data: { stock: { increment: 1 } } });
        }
        await tx.rewardRedemption.update({
          where: { id },
          data: { status: 'CANCELLED', cancelledAt: new Date() },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'redemption.cancel',
          entityType: 'RewardRedemption',
          entityId: id,
          before: { status: 'COMPLETED' },
          after: { status: 'CANCELLED' },
          requestId: dto.requestId,
        });
        return id;
      }),
    );
    return { ...(await this.redemptionById(access, id)), replay: result.replay };
  }

  private async redemptionById(access: Access, id: string): Promise<RedemptionView> {
    return this.repo.tx(async (tx) => {
      const row = await tx.rewardRedemption.findFirst({
        where: { id, cafeId: access.cafeId },
        include: { customer: { select: { name: true } } },
      });
      if (!row) throw new NotFoundException('REDEMPTION_NOT_FOUND');
      return toRedemptionView(row);
    });
  }

  async listRedemptions(access: Access, q: CrmPageQuery & { customerId?: string; status?: string }) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const where: Record<string, unknown> = { cafeId: access.cafeId };
      if (q.customerId) where.customerId = q.customerId;
      if (q.status && q.status !== 'all') where.status = q.status;
      const total = await tx.rewardRedemption.count({ where });
      const rows = await tx.rewardRedemption.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { customer: { select: { name: true } } },
      });
      return { data: rows.map(toRedemptionView), meta: meta(page, limit, total) };
    });
  }

}

type RewardRow = {
  id: string;
  name: string;
  description: string;
  requiredPoints: number;
  stock: number | null;
  isActive: boolean;
  expiresAt: Date | null;
  _count?: { redemptions: number };
};

function toRewardView(row: RewardRow): RewardView {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    requiredPoints: row.requiredPoints,
    stock: row.stock,
    isActive: row.isActive,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    redeemedCount: row._count?.redemptions ?? 0,
  };
}

type RedemptionRow = {
  id: string;
  customerId: string;
  rewardId: string;
  rewardName: string;
  pointsSpent: number;
  status: 'COMPLETED' | 'CANCELLED';
  cancelledAt: Date | null;
  createdAt: Date;
  customer: { name: string };
};

function toRedemptionView(row: RedemptionRow): RedemptionView {
  return {
    id: row.id,
    customerId: row.customerId,
    customerName: row.customer.name,
    rewardId: row.rewardId,
    rewardName: row.rewardName,
    pointsSpent: row.pointsSpent,
    status: row.status,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}