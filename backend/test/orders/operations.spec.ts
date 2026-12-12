import 'reflect-metadata';
import { describe, it, expect, vi } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { midnight } from '../../src/orders/operational-day';
import { DashboardService } from '../../src/orders/services/dashboard.service';
import { OrderRepository } from '../../src/orders/repositories/order.repository';
import { allowedStatuses } from '../../src/orders/policies/order-transition.policy';
import type { PrismaService } from '../../src/prisma/prisma.service';

describe('cafe operations', () => {
  it('keeps carryover orders in the queue but not in today’s distribution', async () => {
    const $queryRaw = vi.fn().mockResolvedValue([
      { status: 'PENDING', hour: null, count: 5, overdue: 3 },
      { status: 'PENDING', hour: 0, count: 2, overdue: 0 },
      { status: 'COMPLETED', hour: 0, count: 4, overdue: 0 },
    ]);
    const summary = await new DashboardService({ $queryRaw } as unknown as PrismaService).summary(
      'cafe-a',
      new Date('2026-01-01T20:45:00Z'),
    );
    expect($queryRaw.mock.calls[0]).toContain('cafe-a');
    expect(summary.today).toBe(6);
    expect(summary.hourly[0]).toBe(6);
    expect(summary.distribution.PENDING).toBe(2);
    expect(summary.queue.PENDING).toBe(7);
    expect(summary.overdue).toBe(3);
  });
  it('applies a literal search, stable pagination and an exclusive end at local midnight', async () => {
    const order = { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(31) };
    const page = await new OrderRepository({ order } as unknown as PrismaService).findByCafe('a', {
      page: 2,
      limit: 10,
      sort: 'oldest',
      search: '50%',
      dateTo: '2025-12-31',
      status: 'READY',
    });
    const args = order.findMany.mock.calls[0][0];
    expect(args).toMatchObject({
      skip: 10,
      take: 10,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      where: {
        cafeId: 'a',
        deletedAt: null,
        status: 'READY',
        createdAt: { lt: new Date('2025-12-31T20:30:00Z') },
      },
    });
    expect(args.where.OR[0].id.contains).toBe('50\\%');
    expect(order.count).toHaveBeenCalledWith({ where: args.where });
    expect(page.meta.totalPages).toBe(4);
    expect(midnight('2026-01-01')).toEqual(args.where.createdAt.lt);
  });
  it('checks prior state in the write and reports lost races', async () => {
    const update = vi
      .fn()
      .mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('changed', { code: 'P2025', clientVersion: '5' }),
      );
    await expect(
      new OrderRepository({ order: { update } } as unknown as PrismaService).updateStatus(
        'id',
        'a',
        'READY',
        'PREPARING',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(update.mock.calls[0][0].where).toEqual({
      id: 'id',
      cafeId: 'a',
      status: 'PREPARING',
      deletedAt: null,
    });
  });
  it('limits the action projection by role and state', () => {
    expect(allowedStatuses('CONFIRMED', 'BARISTA')).toEqual(['PREPARING']);
    expect(allowedStatuses('READY', 'BARISTA')).toEqual([]);
    expect(allowedStatuses('PREPARING', 'CAFE_STAFF')).toEqual([]);
    expect(allowedStatuses('COMPLETED', 'CAFE_MANAGER')).toEqual([]);
    expect(allowedStatuses('PENDING', 'CAFE_OWNER')).toEqual(['CONFIRMED', 'CANCELLED', 'REJECTED']);
  });
});
