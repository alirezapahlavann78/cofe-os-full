import type { SegmentStatistics, SegmentView } from '@cafe/contracts';
import type { SegmentGroup } from '@cafe/contracts';
import { Injectable, NotFoundException } from '@nestjs/common';

import type { Access } from '../finance/finance.policy';
import { allowedBranches } from '../finance/finance.policy';
import { FinanceRepository, audit } from '../finance/finance.repository';

import type { CrmPageQuery, SegmentDto } from './crm.dto';
import { idempotentCrm, validateSegmentTree } from './crm.repository';
import { CustomersService } from './customers.service';

@Injectable()
export class SegmentsService {
  constructor(
    private readonly repo: FinanceRepository,
    private readonly customers: CustomersService,
  ) {}

  async list(access: Access) {
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const rows = await tx.customerSegment.findMany({
        where: { cafeId: access.cafeId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
      return { data: rows.map(toView), meta: { page: 1, limit: rows.length, total: rows.length, totalPages: 1 } };
    });
  }

  async get(access: Access, id: string) {
    return this.repo.tx(async (tx) => {
      await allowedBranches(tx, access);
      const row = await tx.customerSegment.findFirst({ where: { id, cafeId: access.cafeId } });
      if (!row) throw new NotFoundException('SEGMENT_NOT_FOUND');
      return toView(row);
    });
  }

  async create(access: Access, dto: SegmentDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, dto, 'segment.create', async () => {
        validateSegmentTree(dto.conditions);
        const row = await tx.customerSegment.create({
          data: {
            cafeId: access.cafeId,
            name: dto.name.trim(),
            description: dto.description ?? '',
            conditions: dto.conditions as never,
            sortOrder: dto.sortOrder ?? 0,
            isActive: dto.isActive ?? true,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'segment.create',
          entityType: 'CustomerSegment',
          entityId: row.id,
          after: { name: row.name, conditions: dto.conditions },
          requestId: dto.requestId,
        });
        return row.id;
      }),
    );
    return { ...(await this.get(access, result.id)), replay: result.replay };
  }

  async update(access: Access, id: string, dto: SegmentDto) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, { ...dto, segmentId: id }, 'segment.update', async () => {
        const before = await tx.customerSegment.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!before) throw new NotFoundException('SEGMENT_NOT_FOUND');
        validateSegmentTree(dto.conditions);
        await tx.customerSegment.update({
          where: { id },
          data: {
            name: dto.name.trim(),
            description: dto.description ?? before.description,
            conditions: dto.conditions as never,
            sortOrder: dto.sortOrder ?? before.sortOrder,
            isActive: dto.isActive ?? before.isActive,
          },
        });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'segment.update',
          entityType: 'CustomerSegment',
          entityId: id,
          before: { name: before.name, conditions: before.conditions },
          after: { name: dto.name, conditions: dto.conditions },
          requestId: dto.requestId,
        });
        return id;
      }),
    );
    return { ...(await this.get(access, id)), replay: result.replay };
  }

  /** Segments are configuration, not history — deletion removes the definition only. */
  async remove(access: Access, id: string, requestId: string) {
    const result = await this.repo.tx((tx) =>
      idempotentCrm(tx, access.cafeId, { requestId, segmentId: id }, 'segment.delete', async () => {
        const before = await tx.customerSegment.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!before) throw new NotFoundException('SEGMENT_NOT_FOUND');
        await tx.customerSegment.delete({ where: { id } });
        await audit(tx, {
          cafeId: access.cafeId,
          actorId: access.userId,
          action: 'segment.delete',
          entityType: 'CustomerSegment',
          entityId: id,
          before: { name: before.name },
          requestId,
        });
        return id;
      }),
    );
    return { id: result.id, replay: result.replay };
  }

  /** Member preview (paged) using the shared evaluator. */
  async members(access: Access, id: string, q: CrmPageQuery) {
    return this.customers.segmentPreview(access, id, q);
  }

  async statistics(access: Access, id: string): Promise<SegmentStatistics> {
    return this.customers.segmentStats(access, id);
  }
}

function toView(row: {
  id: string;
  name: string;
  description: string;
  conditions: unknown;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
}): SegmentView {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    conditions: row.conditions as SegmentGroup,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
  };
}
