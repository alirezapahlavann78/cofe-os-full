import type { MembershipTierView } from '@cafe/contracts';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import type { Access } from '../finance/finance.policy';
import { allowedBranches } from '../finance/finance.policy';
import { FinanceRepository, audit, money, type Tx } from '../finance/finance.repository';

import type { TierDto, TierReorderDto } from './crm.dto';
import { idempotentCrm } from './crm.repository';

@Injectable()
export class TiersService {
  constructor(private readonly repo: FinanceRepository) {}

  async list(access: Access): Promise<{ data: MembershipTierView[] }> {
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const rows = await tx.membershipTier.findMany({
        where: { cafeId: access.cafeId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      return { data: rows.map(toView) };
    });
  }

  private async assertTier(tx: Tx, cafeId: string, id: string) {
    const tier = await tx.membershipTier.findFirst({ where: { id, cafeId } });
    if (!tier) throw new NotFoundException('TIER_NOT_FOUND');
    return tier;
  }

  async create(access: Access, dto: TierDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, dto, 'tier.create', async () => {
        if (money(dto.minSpend).lt(0)) throw new BadRequestException('TIER_INVALID');
        const row = await tx.membershipTier.create({
          data: {
            cafeId: access.cafeId,
            name: dto.name.trim(),
            sortOrder: dto.sortOrder ?? 0,
            minSpend: money(dto.minSpend).toFixed(2),
            minOrders: dto.minOrders,
            benefits: dto.benefits,
            validityDays: dto.validityDays,
            isActive: dto.isActive ?? true,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'tier.create',
          entityType: 'MembershipTier',
          entityId: row.id,
          after: { name: row.name, minSpend: String(row.minSpend), minOrders: row.minOrders },
          requestId: dto.requestId,
        });
        return row.id;
      }),
    );
    return { ...(await this.byId(access, result.id)), replay: result.replay };
  }

  async update(access: Access, id: string, dto: TierDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, { ...dto, tierId: id }, 'tier.update', async () => {
        const before = await this.assertTier(tx, access.cafeId, id);
        await tx.membershipTier.update({
          where: { id },
          data: {
            name: dto.name.trim(),
            sortOrder: dto.sortOrder ?? before.sortOrder,
            minSpend: money(dto.minSpend).toFixed(2),
            minOrders: dto.minOrders,
            benefits: dto.benefits,
            validityDays: dto.validityDays,
            isActive: dto.isActive ?? before.isActive,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'tier.update',
          entityType: 'MembershipTier',
          entityId: id,
          before: { name: before.name, minSpend: String(before.minSpend), minOrders: before.minOrders },
          after: { name: dto.name, minSpend: dto.minSpend, minOrders: dto.minOrders },
          requestId: dto.requestId,
        });
        return id;
      }),
    );
    return { ...(await this.byId(access, id)), replay: result.replay };
  }

  /** Explicit tier ordering (sortOrder is rewritten from the provided id list). */
  async reorder(access: Access, dto: TierReorderDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, dto, 'tier.reorder', async () => {
        const tiers = await tx.membershipTier.findMany({ where: { cafeId: access.cafeId } });
        const known = new Set(tiers.map((t) => t.id));
        for (const id of dto.ids) if (!known.has(id)) throw new NotFoundException('TIER_NOT_FOUND');
        for (let i = 0; i < dto.ids.length; i++) {
          await tx.membershipTier.update({ where: { id: dto.ids[i] }, data: { sortOrder: i } });
        }
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'tier.reorder',
          entityType: 'MembershipTier',
          entityId: access.cafeId,
          after: { order: dto.ids },
          requestId: dto.requestId,
        });
        return dto.ids[0] ?? access.cafeId;
      }),
    );
    return { ...(await this.list(access)), replay: result.replay };
  }

  private async byId(access: Access, id: string): Promise<MembershipTierView> {
    return this.repo.tx(async (tx) => {
      const tier = await this.assertTier(tx, access.cafeId, id);
      return toView(tier);
    });
  }
}

type TierRow = {
  id: string;
  name: string;
  sortOrder: number;
  minSpend: unknown;
  minOrders: number;
  benefits: unknown;
  validityDays: number;
  isActive: boolean;
};

function toView(row: TierRow): MembershipTierView {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    minSpend: money(String(row.minSpend)).toFixed(2),
    minOrders: row.minOrders,
    benefits: Array.isArray(row.benefits) ? (row.benefits as string[]) : [],
    validityDays: row.validityDays,
    isActive: row.isActive,
  };
}
