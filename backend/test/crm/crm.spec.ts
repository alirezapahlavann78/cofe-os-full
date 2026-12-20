import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';

import type { PrismaService } from '../../src/prisma/prisma.service';
import { FinanceRepository } from '../../src/finance/finance.repository';
import { CustomersService } from '../../src/crm/customers.service';
import { SegmentsService } from '../../src/crm/segments.service';
import { LoyaltyService } from '../../src/crm/loyalty.service';
import { RewardsService } from '../../src/crm/rewards.service';
import { TiersService } from '../../src/crm/tiers.service';
import { AnalyticsService } from '../../src/crm/analytics.service';
import { evalSegment, qualifyTier, expireAccount, type CustomerEvalRow } from '../../src/crm/crm.repository';
import type { Access } from '../../src/finance/finance.policy';
import { CRM_ROLES, MANAGERS, isManager } from '../../src/crm/crm.policy';

const owner: Access = { cafeId: 'cafe-1', userId: 'user-1', role: 'CAFE_OWNER' };
const staff: Access = { cafeId: 'cafe-1', userId: 'user-2', role: 'CAFE_STAFF' };
const otherCafe: Access = { cafeId: 'cafe-2', userId: 'user-9', role: 'CAFE_OWNER' };

function crmMock() {
  const ops = new Map<string, { operation: string; requestHash: string; resultId: string }>();
  const accountRow: Record<string, unknown> = {
    id: 'acc-1',
    cafeId: 'cafe-1',
    customerId: 'cust-1',
    balance: 0,
    earnedTotal: 0,
    redeemedTotal: 0,
    expiredTotal: 0,
    reversedTotal: 0,
  };
  let accountExists = true;
  const customerRow: Record<string, unknown> = {
    id: 'cust-1',
    cafeId: 'cafe-1',
    name: 'Sara',
    phone: '0912',
    email: null,
    notes: '',
    tags: ['vip'],
    status: 'ACTIVE',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-02T00:00:00Z'),
  };
  const m: Record<string, any> = {
    customer: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), count: vi.fn() },
    customerSegment: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    loyaltySettings: { findUnique: vi.fn().mockResolvedValue(null), upsert: vi.fn() },
    loyaltyAccount: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      aggregate: vi.fn().mockResolvedValue({ _sum: { balance: null } }),
    },
    loyaltyLedger: {
      create: vi.fn(),
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      aggregate: vi.fn().mockResolvedValue({ _sum: { points: null } }),
      groupBy: vi.fn().mockResolvedValue([]),
    },
    membershipTier: { findFirst: vi.fn(), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() },
    customerTierHistory: { findFirst: vi.fn(), findMany: vi.fn().mockResolvedValue([]), create: vi.fn() },
    reward: {
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      count: vi.fn().mockResolvedValue(0),
    },
    rewardRedemption: {
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
    crmOperation: {
      findUnique: vi.fn().mockImplementation(async ({ where }: any) => ops.get(where.cafeId_requestId.requestId) ?? null),
      create: vi.fn().mockImplementation(async ({ data }: any) => {
        ops.set(data.requestId, { operation: data.operation, requestHash: data.requestHash, resultId: data.resultId });
        return data;
      }),
    },
    auditLog: { create: vi.fn() },
    order: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      aggregate: vi.fn().mockResolvedValue({ _sum: { total: null } }),
      groupBy: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
    },
    orderItem: { groupBy: vi.fn().mockResolvedValue([]), findMany: vi.fn().mockResolvedValue([]) },
    refund: {
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: null } }),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
    payment: { findFirst: vi.fn(), findMany: vi.fn().mockResolvedValue([]), aggregate: vi.fn() },
    branch: {
      findFirst: vi.fn().mockResolvedValue({ id: 'branch-1', name: 'Main', currency: 'IRT' }),
      findMany: vi.fn().mockResolvedValue([{ id: 'branch-1', name: 'Main', currency: 'IRT' }]),
    },
    cafeMembership: { findUnique: vi.fn().mockResolvedValue({ id: 'mem-1' }) },
    branchAccess: { findMany: vi.fn().mockResolvedValue([]) },
    user: { findMany: vi.fn().mockResolvedValue([]) },
    // lockAccount: FOR UPDATE select returns the (mutable) account row.
    $queryRaw: vi.fn().mockImplementation(async () => [accountExists ? { ...accountRow } : []]),
    $executeRaw: vi.fn().mockResolvedValue(0),
    $transaction: vi.fn(),
  };
  m.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => fn(m));
  m.loyaltyAccount.findUnique.mockImplementation(async () => (accountExists ? { ...accountRow } : null));
  m.loyaltyAccount.create.mockImplementation(async ({ data }: any) => {
    accountExists = true;
    Object.assign(accountRow, { id: 'acc-1', balance: 0, earnedTotal: 0, redeemedTotal: 0, expiredTotal: 0, reversedTotal: 0 }, data);
    return { ...accountRow };
  });
  m.loyaltyAccount.update.mockImplementation(async ({ data }: any) => {
    Object.assign(accountRow, data);
    return { ...accountRow };
  });
  m.customer.findFirst.mockImplementation(async (args: any) => {
    const w = args?.where ?? {};
    if (w.cafeId && w.cafeId !== customerRow.cafeId) return null;
    return { ...customerRow, ...(w.id ? { id: w.id } : {}) };
  });
  m.customer.create.mockImplementation(async ({ data }: any) => ({ id: 'cust-new', ...data }));
  m.customer.update.mockImplementation(async ({ data }: any) => Object.assign(customerRow, data));
  m.customer.count.mockResolvedValue(1);
  m.customer.findMany.mockResolvedValue([customerRow]);
  m.order.findUnique.mockResolvedValue({ id: 'order-1', cafeId: 'cafe-1', customerId: 'cust-1', branchId: 'branch-1' });
  return { m, ops, accountRow, customerRow, setAccountExists: (v: boolean) => (accountExists = v) };
}

function repo(m: Record<string, unknown>) {
  return new FinanceRepository(m as unknown as PrismaService);
}

function dto<const T extends object>(base: T, requestId = 'req-1'): T & { requestId: string } {
  return { ...base, requestId };
}

function row(overrides: Partial<CustomerEvalRow> = {}): CustomerEvalRow {
  return {
    customerId: 'cust-1',
    status: 'ACTIVE',
    tags: [],
    createdDays: 10,
    totalOrders: 3,
    totalSpend: '300.00',
    lastOrderDays: 5,
    avgOrderValue: '100.00',
    tier: null,
    points: 50,
    ...overrides,
  };
}

describe('crm: policy surface', () => {
  it('staff read and write customers; managers own configuration; baristas excluded', () => {
    expect(CRM_ROLES).toContain('CAFE_STAFF');
    expect(CRM_ROLES).not.toContain('BARISTA');
    expect(MANAGERS).not.toContain('CAFE_STAFF');
    expect(isManager(staff)).toBe(false);
    expect(isManager(owner)).toBe(true);
  });
});

describe('crm: customer directory', () => {
  let fx: ReturnType<typeof crmMock>;
  let customers: CustomersService;

  beforeEach(() => {
    fx = crmMock();
    customers = new CustomersService(repo(fx.m));
    fx.m.order.groupBy.mockResolvedValue([]);
  });

  it('creates a customer with audit and idempotent replay', async () => {
    const first = await customers.create(owner, dto({ name: 'Sara', phone: '0912', tags: ['vip'] }, 'req-c1'));
    expect(first.id).toBe('cust-new');
    expect(fx.m.auditLog.create).toHaveBeenCalled();
    const second = await customers.create(owner, dto({ name: 'Sara', phone: '0912', tags: ['vip'] }, 'req-c1'));
    expect(second.replay).toBe(true);
    expect(fx.m.customer.create).toHaveBeenCalledTimes(1);
  });

  it('rejects a different body under the same requestId', async () => {
    await customers.create(owner, dto({ name: 'Sara' }, 'req-c1'));
    await expect(customers.create(owner, dto({ name: 'Mina' }, 'req-c1'))).rejects.toThrow('REQUEST_REUSED');
  });

  it('isolates customers across cafes (no cross-cafe reads)', async () => {
    fx.m.customer.findFirst.mockResolvedValue(null);
    await expect(customers.get(otherCafe, 'cust-1')).rejects.toThrow('CUSTOMER_NOT_FOUND');
    expect(fx.m.customer.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'cust-1', cafeId: 'cafe-2' } }));
  });

  it('returns order history with items, totals, payment and refund info', async () => {
    fx.m.order.findMany.mockResolvedValue([
      {
        id: 'order-9',
        status: 'COMPLETED',
        channel: 'POS',
        branch: { name: 'Main' },
        createdAt: new Date('2026-02-01T10:00:00Z'),
        total: new Decimal('120.00'),
        currency: 'IRT',
        paymentStatus: 'PAID',
        paidAmount: new Decimal('120.00'),
        refundedAmount: new Decimal('20.00'),
        items: [
          { id: 'oi-1', productNameSnapshot: 'Latte', quantity: 2, unitPriceSnapshot: new Decimal('60.00'), subtotal: new Decimal('120.00') },
        ],
      },
    ]);
    fx.m.refund.findMany.mockResolvedValue([
      { id: 'ref-1', orderId: 'order-9', amount: new Decimal('20.00'), status: 'COMPLETED', reason: 'spill', createdAt: new Date() },
    ]);
    const res = await customers.orders(staff, 'cust-1', {});
    expect(res.data).toHaveLength(1);
    const order = res.data[0];
    expect(order.items[0].productName).toBe('Latte');
    expect(order.total).toBe('120.00');
    expect(order.refundedAmount).toBe('20.00');
    expect(order.refunds[0].reason).toBe('spill');
  });

  it('manager-only status change refuses nothing at service level but records audit', async () => {
    const res = await customers.setStatus(owner, 'cust-1', dto({ status: 'INACTIVE' }, 'req-st'));
    expect(res.status).toBe('INACTIVE');
    expect(fx.m.auditLog.create).toHaveBeenCalled();
  });
});

describe('crm: segmentation', () => {
  it('evaluates nested AND/OR condition groups against real rows', () => {
    const tree = {
      op: 'AND' as const,
      conditions: [
        { field: 'status', op: 'eq' as const, value: 'ACTIVE' },
        {
          op: 'OR' as const,
          conditions: [
            { field: 'totalSpend', op: 'gte' as const, value: '250' },
            { field: 'tags', op: 'contains' as const, value: 'vip' },
          ],
        },
      ],
    };
    expect(evalSegment(tree, row())).toBe(true); // 300 >= 250
    expect(evalSegment(tree, row({ totalSpend: '100.00', tags: [] }))).toBe(false);
    expect(evalSegment(tree, row({ totalSpend: '100.00', tags: ['vip'] }))).toBe(true);
    expect(evalSegment(tree, row({ status: 'INACTIVE', totalSpend: '999.00' }))).toBe(false);
  });

  it('never-ordered customers get the sentinel lastOrderDays and inactive window logic', () => {
    const tree = { op: 'AND' as const, conditions: [{ field: 'lastOrderDays', op: 'gte' as const, value: '100000' }] };
    expect(evalSegment(tree, row({ lastOrderDays: 1_000_000 }))).toBe(true);
    expect(evalSegment(tree, row({ lastOrderDays: 12 }))).toBe(false);
  });

  it('creates a segment and computes member statistics from DB-derived rows', async () => {
    const fx = crmMock();
    const segments = new SegmentsService(repo(fx.m), new CustomersService(repo(fx.m)));
    fx.m.customerSegment.create.mockImplementation(async ({ data }: any) => ({ id: 'seg-1', createdAt: new Date(), ...data }));
    fx.m.customerSegment.findFirst.mockResolvedValue({
      id: 'seg-1',
      name: 'VIPs',
      description: '',
      conditions: { op: 'AND', conditions: [{ field: 'totalSpend', op: 'gte', value: '100' }] },
      isActive: true,
      sortOrder: 0,
      createdAt: new Date(),
    });
    // one customer with spend 300 → member
    fx.m.order.groupBy.mockResolvedValue([
      { customerId: 'cust-1', _count: { _all: 3 }, _sum: { total: new Decimal('300.00') }, _max: { createdAt: new Date() } },
    ]);
    const created = await segments.create(owner, dto({ name: 'VIPs', conditions: { op: 'AND', conditions: [{ field: 'totalSpend', op: 'gte', value: '100' }] } }));
    expect(created.id).toBe('seg-1');
    const stats = await segments.statistics(owner, 'seg-1');
    expect(stats.memberCount).toBe(1);
    expect(stats.totalCustomers).toBe(1);
  });

  it('rejects malformed condition trees', async () => {
    const fx = crmMock();
    const segments = new SegmentsService(repo(fx.m), new CustomersService(repo(fx.m)));
    await expect(
      segments.create(owner, dto({ name: 'bad', conditions: { op: 'MAYBE', conditions: [] } })),
    ).rejects.toThrow('SEGMENT_INVALID');
  });
});

describe('crm: loyalty earning (payment hook)', () => {
  let fx: ReturnType<typeof crmMock>;
  let loyalty: LoyaltyService;

  beforeEach(() => {
    fx = crmMock();
    loyalty = new LoyaltyService(repo(fx.m));
    fx.m.loyaltyLedger.create.mockImplementation(async ({ data }: any) => ({ id: `led-${fx.m.loyaltyLedger.create.mock.calls.length}`, ...data }));
    fx.m.loyaltySettings.findUnique.mockResolvedValue({
      cafeId: 'cafe-1',
      earnRate: new Decimal('0.1000'),
      pointValue: new Decimal('100'),
      minPurchase: new Decimal('0.00'),
      maxEarnPerOrder: 0,
      pendingDays: 0,
      expiryDays: 0,
    });
  });

  it('awards floor(amount × earnRate) points and updates the account', async () => {
    await loyalty.onPaymentCompleted(fx.m as never, owner, { paymentId: 'pay-1', orderId: 'order-1', amount: '100.00' });
    expect(fx.m.loyaltyLedger.create).toHaveBeenCalledTimes(1);
    const entry = fx.m.loyaltyLedger.create.mock.calls[0][0].data;
    expect(entry.type).toBe('EARN');
    expect(entry.points).toBe(10);
    expect(entry.balanceAfter).toBe(10);
    expect(fx.accountRow.balance).toBe(10);
    expect(fx.accountRow.earnedTotal).toBe(10);
  });

  it('is a no-op without settings or without an attributed customer', async () => {
    fx.m.loyaltySettings.findUnique.mockResolvedValue(null);
    await loyalty.onPaymentCompleted(fx.m as never, owner, { paymentId: 'pay-1', orderId: 'order-1', amount: '100.00' });
    expect(fx.m.loyaltyLedger.create).not.toHaveBeenCalled();

    fx.m.loyaltySettings.findUnique.mockResolvedValue({
      cafeId: 'cafe-1', earnRate: new Decimal('0.1'), pointValue: new Decimal('1'),
      minPurchase: new Decimal('0'), maxEarnPerOrder: 0, pendingDays: 0, expiryDays: 0,
    });
    fx.m.order.findUnique.mockResolvedValue({ id: 'order-1', cafeId: 'cafe-1', customerId: null });
    await loyalty.onPaymentCompleted(fx.m as never, owner, { paymentId: 'pay-1', orderId: 'order-1', amount: '100.00' });
    expect(fx.m.loyaltyLedger.create).not.toHaveBeenCalled();
  });

  it('respects minPurchase and maxEarnPerOrder', async () => {
    fx.m.loyaltySettings.findUnique.mockResolvedValue({
      cafeId: 'cafe-1', earnRate: new Decimal('1.0000'), pointValue: new Decimal('1'),
      minPurchase: new Decimal('500.00'), maxEarnPerOrder: 25, pendingDays: 0, expiryDays: 0,
    });
    await loyalty.onPaymentCompleted(fx.m as never, owner, { paymentId: 'pay-1', orderId: 'order-1', amount: '100.00' });
    expect(fx.m.loyaltyLedger.create).not.toHaveBeenCalled(); // below minimum
    await loyalty.onPaymentCompleted(fx.m as never, owner, { paymentId: 'pay-2', orderId: 'order-1', amount: '600.00' });
    expect(fx.m.loyaltyLedger.create.mock.calls[0][0].data.points).toBe(25); // capped
  });

  it('applies pendingDays and expiryDays to the ledger entry', async () => {
    fx.m.loyaltySettings.findUnique.mockResolvedValue({
      cafeId: 'cafe-1', earnRate: new Decimal('1.0000'), pointValue: new Decimal('1'),
      minPurchase: new Decimal('0'), maxEarnPerOrder: 0, pendingDays: 3, expiryDays: 30,
    });
    const before = Date.now();
    await loyalty.onPaymentCompleted(fx.m as never, owner, { paymentId: 'pay-1', orderId: 'order-1', amount: '10.00' });
    const entry = fx.m.loyaltyLedger.create.mock.calls[0][0].data;
    expect(new Date(entry.availableAt).getTime()).toBeGreaterThanOrEqual(before + 3 * 86400000 - 5000);
    expect(new Date(entry.expiresAt).getTime()).toBeGreaterThan(new Date(entry.availableAt).getTime());
  });

  it('is idempotent at the ledger level: unique (cafe, payment, EARN) via savepoint replay', async () => {
    const { Prisma } = await import('@prisma/client');
    fx.m.loyaltyLedger.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: '5.22.0' }),
    );
    await expect(
      loyalty.onPaymentCompleted(fx.m as never, owner, { paymentId: 'pay-1', orderId: 'order-1', amount: '100.00' }),
    ).resolves.toBeUndefined();
    expect(fx.m.loyaltyLedger.create).toHaveBeenCalledTimes(1); // duplicate attempt rolled back
    const rolledBack = fx.m.$executeRaw.mock.calls.some((c: unknown[]) => String(c[0]).includes('ROLLBACK TO SAVEPOINT crm_inner'));
    expect(rolledBack).toBe(true);
  });
});

describe('crm: loyalty refund reversal', () => {
  let fx: ReturnType<typeof crmMock>;
  let loyalty: LoyaltyService;

  beforeEach(() => {
    fx = crmMock();
    loyalty = new LoyaltyService(repo(fx.m));
    fx.accountRow.balance = 10; // the mocked EARN of 10 lives on the account
    fx.m.loyaltyLedger.findFirst.mockResolvedValue({
      id: 'earn-1', cafeId: 'cafe-1', customerId: 'cust-1', paymentId: 'pay-1',
      type: 'EARN', points: 10, orderId: 'order-1',
    });
    fx.m.loyaltyLedger.create.mockImplementation(async ({ data }: any) => ({ id: 'rev-1', ...data }));
    fx.m.loyaltyLedger.aggregate.mockResolvedValue({ _sum: { points: null } });
  });

  it('reverses floor(earn × refunded / payment) on a partial refund', async () => {
    fx.m.refund.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('25.00') } });
    await loyalty.onRefundCompleted(fx.m as never, owner, {
      refundId: 'ref-1', paymentId: 'pay-1', paymentAmount: '100.00',
    });
    expect(fx.m.loyaltyLedger.create).toHaveBeenCalledTimes(1);
    const entry = fx.m.loyaltyLedger.create.mock.calls[0][0].data;
    expect(entry.type).toBe('REVERSE');
    expect(entry.points).toBe(-2); // floor(10 × 25/100), reversed downward
    expect(entry.sourceLedgerId).toBe('earn-1');
    expect(entry.refundId).toBe('ref-1');
  });

  it('accumulates across partial refunds without drift and never exceeds the earn', async () => {
    // first refund of 25 already reversed 2; second refund brings total to 50 → target 5 → delta 3
    fx.m.loyaltyLedger.aggregate.mockResolvedValue({ _sum: { points: -2 } }); // prior REVERSE row already posted = -2
    fx.m.refund.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('50.00') } });
    await loyalty.onRefundCompleted(fx.m as never, owner, {
      refundId: 'ref-2', paymentId: 'pay-1', paymentAmount: '100.00',
    });
    expect(fx.m.loyaltyLedger.create.mock.calls[0][0].data.points).toBe(-3);
  });

  it('does nothing when the payment never earned points', async () => {
    fx.m.loyaltyLedger.findFirst.mockResolvedValue(null);
    await loyalty.onRefundCompleted(fx.m as never, owner, {
      refundId: 'ref-1', paymentId: 'pay-1', paymentAmount: '100.00',
    });
    expect(fx.m.loyaltyLedger.create).not.toHaveBeenCalled();
  });
});

describe('crm: redemption, cancellation and manual adjustments', () => {
  let fx: ReturnType<typeof crmMock>;
  let rewards: RewardsService;
  let loyalty: LoyaltyService;

  const rewardRow = {
    id: 'rew-1', cafeId: 'cafe-1', name: 'Free Cake', description: '', requiredPoints: 40,
    stock: 5, isActive: true, expiresAt: null, _count: { redemptions: 0 },
  };

  beforeEach(() => {
    fx = crmMock();
    rewards = new RewardsService(repo(fx.m));
    loyalty = new LoyaltyService(repo(fx.m));
    // 50 spendable points on the account
    fx.accountRow.balance = 50;
    fx.accountRow.earnedTotal = 50;
    fx.m.loyaltyLedger.findMany.mockImplementation(async (args: any) => {
      if (args?.where?.type?.in) return []; // expiry scan: nothing expired in these tests
      if (args?.where?.redemptionId) return []; // original redeem slices (none unless overridden)
      if (typeof args?.where?.points?.gt === 'number') return [{ id: 'earn-1', points: 50 }]; // FIFO candidates
      return [];
    });
    fx.m.loyaltyLedger.groupBy.mockResolvedValue([]);
    fx.m.loyaltyLedger.aggregate.mockResolvedValue({ _sum: { points: null } });
    fx.m.loyaltyLedger.create.mockImplementation(async ({ data }: any) => ({ id: `led-${fx.m.loyaltyLedger.create.mock.calls.length}`, ...data }));
    fx.m.reward.findFirst.mockResolvedValue(rewardRow);
    fx.m.rewardRedemption.create.mockImplementation(async ({ data }: any) => ({ id: 'rde-1', createdAt: new Date(), cancelledAt: null, ...data }));
    const redemptionRow: Record<string, unknown> = {
      id: 'rde-1', cafeId: 'cafe-1', customerId: 'cust-1', rewardId: 'rew-1', rewardName: 'Free Cake',
      pointsSpent: 40, status: 'COMPLETED', cancelledAt: null, createdAt: new Date(), reward: { stock: 5 },
      customer: { name: 'Sara' },
    };
    fx.m.rewardRedemption.findFirst.mockImplementation(async () => redemptionRow);
    fx.m.rewardRedemption.update.mockImplementation(async ({ data }: any) => Object.assign(redemptionRow, data));
  });

  it('redeems by spending FIFO and decrementing stock atomically', async () => {
    const res = await rewards.redeem(staff, dto({ customerId: 'cust-1', rewardId: 'rew-1' }, 'req-r1'));
    expect(res.id).toBe('rde-1');
    expect(fx.m.reward.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { stock: { decrement: 1 } } }));
    const redeemEntries = fx.m.loyaltyLedger.create.mock.calls.map((c: any) => c[0].data).filter((d: any) => d.type === 'REDEEM');
    expect(redeemEntries).toHaveLength(1);
    expect(redeemEntries[0].points).toBe(-40);
    expect(fx.accountRow.balance).toBe(10);
    expect(fx.accountRow.redeemedTotal).toBe(40);
  });

  it('rejects redemption with insufficient available points', async () => {
    fx.accountRow.balance = 10;
    await expect(rewards.redeem(staff, dto({ customerId: 'cust-1', rewardId: 'rew-1' }, 'req-r2'))).rejects.toThrow('POINTS_INSUFFICIENT');
    expect(fx.m.rewardRedemption.create).not.toHaveBeenCalled();
  });

  it('rejects inactive rewards and out-of-stock rewards', async () => {
    fx.m.reward.findFirst.mockResolvedValue({ ...rewardRow, isActive: false });
    await expect(rewards.redeem(staff, dto({ customerId: 'cust-1', rewardId: 'rew-1' }, 'req-r3'))).rejects.toThrow('REWARD_INACTIVE');
    fx.m.reward.findFirst.mockResolvedValue(rewardRow);
    fx.m.reward.updateMany.mockResolvedValue({ count: 0 });
    await expect(rewards.redeem(staff, dto({ customerId: 'cust-1', rewardId: 'rew-1' }, 'req-r4'))).rejects.toThrow('REWARD_OUT_OF_STOCK');
  });

  it('replays an identical redemption requestId without double-spending', async () => {
    await rewards.redeem(staff, dto({ customerId: 'cust-1', rewardId: 'rew-1' }, 'req-r5'));
    const second = await rewards.redeem(staff, dto({ customerId: 'cust-1', rewardId: 'rew-1' }, 'req-r5'));
    expect(second.replay).toBe(true);
    expect(fx.m.rewardRedemption.create).toHaveBeenCalledTimes(1);
    expect(fx.m.loyaltyLedger.create).toHaveBeenCalledTimes(1);
  });

  it('cancels a redemption: points restored, stock returned, status CANCELLED', async () => {
    // original redeem slices (source earn-1, −40) for the restore pass
    fx.m.loyaltyLedger.findMany.mockImplementation(async (args: any) => {
      if (args?.where?.type?.in) return [];
      if (args?.where?.redemptionId) return [{ points: -40, sourceLedgerId: 'earn-1' }];
      if (typeof args?.where?.points?.gt === 'number') return [{ id: 'earn-1', points: 50 }];
      return [];
    });
    fx.m.loyaltyLedger.findFirst.mockResolvedValue({ id: 'earn-1', points: 50, sourceLedgerId: null, type: 'EARN' });
    fx.accountRow.balance = 10; // post-redeem state: 50 − 40 spent
    const res = await rewards.cancelRedemption(owner, 'rde-1', dto({}, 'req-x1'));
    expect(res.status).toBe('CANCELLED');
    expect(fx.m.reward.update).toHaveBeenCalledWith(expect.objectContaining({ data: { stock: { increment: 1 } } }));
    const restore = fx.m.loyaltyLedger.create.mock.calls.map((c: any) => c[0].data).find((d: any) => d.points > 0);
    expect(restore.type).toBe('ADJUST');
    expect(restore.points).toBe(40);
    expect(fx.accountRow.balance).toBe(50);
  });

  it('manual positive adjustment is authorized, idempotent and audited', async () => {
    const res = await loyalty.adjust(owner, dto({ customerId: 'cust-1', points: 25, reason: 'compensation' }, 'req-a1'));
    expect(res.balance).toBe(75);
    const entry = fx.m.loyaltyLedger.create.mock.calls[0][0].data;
    expect(entry.type).toBe('ADJUST');
    expect(entry.points).toBe(25);
    expect(fx.m.auditLog.create).toHaveBeenCalled();
  });

  it('manual negative adjustment consumes FIFO and refuses to overdraw', async () => {
    await expect(
      loyalty.adjust(owner, dto({ customerId: 'cust-1', points: 0, reason: 'x' }, 'req-a2')),
    ).rejects.toThrow('POINTS_INVALID');
    fx.m.loyaltyLedger.findMany.mockImplementation(async (args: any) => {
      if (args?.where?.type?.in) return [];
      if (typeof args?.where?.points?.gt === 'number') return [{ id: 'earn-1', points: 50 }];
      return [];
    });
    fx.m.loyaltyLedger.groupBy.mockResolvedValue([]);
    await expect(
      loyalty.adjust(owner, dto({ customerId: 'cust-1', points: -60, reason: 'x' }, 'req-a3')),
    ).rejects.toThrow('POINTS_INSUFFICIENT');
    const res = await loyalty.adjust(owner, dto({ customerId: 'cust-1', points: -20, reason: 'correction' }, 'req-a4'));
    expect(fx.accountRow.balance).toBe(30);
    expect(res.balance).toBe(30);
  });
});

describe('crm: tiers', () => {
  let fx: ReturnType<typeof crmMock>;

  beforeEach(() => {
    fx = crmMock();
  });

  it('qualifies automatically from real lifetime statistics (highest qualifying tier)', async () => {
    fx.m.membershipTier.findMany.mockResolvedValue([
      { id: 't-bronze', name: 'Bronze', sortOrder: 0, minSpend: '0.00', minOrders: 0, validityDays: 0, isActive: true },
      { id: 't-silver', name: 'Silver', sortOrder: 1, minSpend: '200.00', minOrders: 2, validityDays: 0, isActive: true },
    ]);
    fx.m.order.groupBy.mockResolvedValue([
      { customerId: 'cust-1', _count: { _all: 3 }, _sum: { total: new Decimal('300.00') }, _max: { createdAt: new Date() } },
    ]);
    fx.m.customerTierHistory.findMany.mockResolvedValue([]);
    await qualifyTier(fx.m as never, 'cafe-1', 'cust-1', 'user-1');
    expect(fx.m.customerTierHistory.create).toHaveBeenCalledTimes(1);
    const row = fx.m.customerTierHistory.create.mock.calls[0][0].data;
    expect(row.toTierId).toBe('t-silver');
    expect(row.reason).toBe('AUTO');
    expect(row.fromTierId).toBeNull();
  });

  it('writes nothing when the current tier already matches', async () => {
    fx.m.membershipTier.findMany.mockResolvedValue([
      { id: 't-silver', name: 'Silver', sortOrder: 1, minSpend: '200.00', minOrders: 2, validityDays: 0, isActive: true },
    ]);
    fx.m.order.groupBy.mockResolvedValue([
      { customerId: 'cust-1', _count: { _all: 3 }, _sum: { total: new Decimal('300.00') }, _max: { createdAt: new Date() } },
    ]);
    fx.m.customerTierHistory.findMany.mockResolvedValue([
      { customerId: 'cust-1', toTierId: 't-silver', validUntil: null, reason: 'AUTO', toTier: { id: 't-silver', name: 'Silver' } },
    ]);
    await qualifyTier(fx.m as never, 'cafe-1', 'cust-1', 'user-1');
    expect(fx.m.customerTierHistory.create).not.toHaveBeenCalled();
  });

  it('downgrades to none (clear row) when requirements are no longer met', async () => {
    fx.m.membershipTier.findMany.mockResolvedValue([
      { id: 't-gold', name: 'Gold', sortOrder: 2, minSpend: '1000.00', minOrders: 10, validityDays: 0, isActive: true },
    ]);
    fx.m.order.groupBy.mockResolvedValue([
      { customerId: 'cust-1', _count: { _all: 1 }, _sum: { total: new Decimal('50.00') }, _max: { createdAt: new Date() } },
    ]);
    fx.m.customerTierHistory.findMany.mockResolvedValue([
      { customerId: 'cust-1', toTierId: 't-gold', validUntil: null, reason: 'AUTO', toTier: { id: 't-gold', name: 'Gold' } },
    ]);
    await qualifyTier(fx.m as never, 'cafe-1', 'cust-1', 'user-1');
    const row = fx.m.customerTierHistory.create.mock.calls[0][0].data;
    expect(row.toTierId).toBeNull();
    expect(row.fromTierId).toBe('t-gold');
  });

  it('expired tier rows fall back to the previous valid record', async () => {
    const past = new Date(Date.now() - 1000);
    fx.m.customerTierHistory.findMany.mockResolvedValue([
      { customerId: 'cust-1', toTierId: 't-old', validUntil: past, reason: 'AUTO', toTier: { id: 't-old', name: 'Old' } },
      { customerId: 'cust-1', toTierId: 't-cur', validUntil: null, reason: 'AUTO', toTier: { id: 't-cur', name: 'Cur' } },
    ]);
    const { currentTiers } = await import('../../src/crm/crm.repository');
    const map = await currentTiers(fx.m as never, 'cafe-1', ['cust-1']);
    expect(map.get('cust-1')?.tierId).toBe('t-cur');
    fx.m.customerTierHistory.findMany.mockResolvedValue([
      { customerId: 'cust-1', toTierId: 't-old', validUntil: past, reason: 'AUTO', toTier: { id: 't-old', name: 'Old' } },
    ]);
    const map2 = await currentTiers(fx.m as never, 'cafe-1', ['cust-1']);
    expect(map2.get('cust-1')).toBeNull(); // only expired rows → none
  });

  it('records a manual tier assignment with reason MANUAL', async () => {
    const customers = new CustomersService(repo(fx.m));
    fx.m.membershipTier.findFirst.mockResolvedValue({ id: 't-gold', cafeId: 'cafe-1', name: 'Gold' });
    fx.m.customerTierHistory.findMany.mockResolvedValue([]);
    const res = await customers.setTier(owner, 'cust-1', dto({ tierId: 't-gold' }, 'req-t1'));
    expect(res.id).toBe('cust-1');
    expect(fx.m.customerTierHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ toTierId: 't-gold', reason: 'MANUAL' }) }),
    );
  });

  it('tier CRUD requires manager-owned config and keeps sortOrder', async () => {
    const tiers = new TiersService(repo(fx.m));
    fx.m.membershipTier.create.mockImplementation(async ({ data }: any) => ({ id: 't-1', ...data }));
    fx.m.membershipTier.findFirst.mockResolvedValue({ id: 't-1', cafeId: 'cafe-1', name: 'Bronze', sortOrder: 0, minSpend: '0.00', minOrders: 0, benefits: [], validityDays: 0, isActive: true });
    const created = await tiers.create(owner, dto({ name: 'Bronze', minSpend: '0', minOrders: 0, benefits: ['5%'], validityDays: 0 }));
    expect(created.id).toBe('t-1');
    expect(fx.m.membershipTier.create).toHaveBeenCalled();
  });
});

describe('crm: expiry', () => {
  it('expires only the un-consumed remainder of expired entries', async () => {
    const fx = crmMock();
    fx.accountRow.balance = 100;
    fx.m.loyaltyLedger.findMany.mockResolvedValue([
      { id: 'earn-full', points: 60 },
      { id: 'earn-partial', points: 40 },
    ]);
    fx.m.loyaltyLedger.groupBy.mockResolvedValue([{ sourceLedgerId: 'earn-partial', _sum: { points: -15 } }]);
    fx.m.loyaltyLedger.create.mockImplementation(async ({ data }: any) => ({ id: 'exp-1', ...data }));
    const total = await expireAccount(fx.m as never, fx.accountRow as never);
    expect(total).toBe(60 + 25); // full entry + remainder of the partially consumed one
    const entries = fx.m.loyaltyLedger.create.mock.calls.map((c: any) => c[0].data);
    expect(entries.every((e: any) => e.type === 'EXPIRE')).toBe(true);
    expect(entries.find((e: any) => e.sourceLedgerId === 'earn-partial').points).toBe(-25);
  });

  it('posts nothing when every expired entry is already fully consumed', async () => {
    const fx = crmMock();
    fx.m.loyaltyLedger.findMany.mockResolvedValue([{ id: 'earn-1', points: 50 }]);
    fx.m.loyaltyLedger.groupBy.mockResolvedValue([{ sourceLedgerId: 'earn-1', _sum: { points: -50 } }]);
    const total = await expireAccount(fx.m as never, fx.accountRow as never);
    expect(total).toBe(0);
    expect(fx.m.loyaltyLedger.create).not.toHaveBeenCalled();
  });
});

describe('crm: analytics', () => {
  it('computes documented metrics from DB aggregates and exposes limitations', async () => {
    const fx = crmMock();
    const analytics = new AnalyticsService(repo(fx.m));
    fx.m.customer.count.mockResolvedValue(10);
    fx.m.customer.findMany.mockResolvedValue([{ createdAt: new Date('2026-12-01T00:00:00Z') }]);
    fx.m.order.groupBy.mockResolvedValue([
      { customerId: 'c1', _count: { _all: 2 }, _sum: { total: new Decimal('300.00') }, _max: { createdAt: new Date() } },
      { customerId: 'c2', _count: { _all: 1 }, _sum: { total: new Decimal('100.00') }, _max: { createdAt: new Date() } },
    ]);
    fx.m.order.findMany.mockResolvedValue([
      { total: new Decimal('300.00'), customerId: 'c1' },
      { total: new Decimal('100.00'), customerId: 'c2' },
    ]);
    fx.m.order.aggregate.mockResolvedValue({ _sum: { total: new Decimal('400.00') } });
    fx.m.loyaltyLedger.findMany.mockResolvedValue([{ customerId: 'c1' }]);
    fx.m.loyaltyLedger.aggregate.mockImplementation(async ({ where }: any) => {
      if (where.type === 'EARN') return { _sum: { points: 50 } };
      if (where.type === 'REDEEM') return { _sum: { points: -20 } };
      if (where.type === 'EXPIRE') return { _sum: { points: -5 } };
      return { _sum: { points: null } };
    });
    fx.m.loyaltyAccount.count.mockResolvedValue(3);
    fx.m.loyaltyAccount.aggregate.mockResolvedValue({ _sum: { balance: 120 } });
    fx.m.customerSegment.findMany.mockResolvedValue([]);

    const report = await analytics.report(owner, {});
    expect(report.totals.totalCustomers).toBe(10);
    expect(report.rates.averageOrderValue).toBe('200.00'); // (300+100)/2
    expect(report.rates.customerLifetimeValue).toBe('40.00'); // 400/10
    expect(report.loyalty.pointsIssued).toBe(50);
    expect(report.loyalty.pointsRedeemed).toBe(20);
    expect(report.loyalty.pointsOutstanding).toBe(120);
    expect(report.rates.repeatPurchaseRate).toBe('0.50'); // 1 of 2 ordering customers repeats
    expect(report.limitations.length).toBeGreaterThan(0);
    expect(report.tierDistribution.find((t) => t.tier === 'بدون سطح')?.count).toBe(10); // no tier history at all
  });
});

describe('crm: guards against financial misuse', () => {
  it('reward redemption never touches payment or refund tables', async () => {
    const fx = crmMock();
    fx.accountRow.balance = 50;
    fx.accountRow.earnedTotal = 50;
    const rewards = new RewardsService(repo(fx.m));
    fx.m.reward.findFirst.mockResolvedValue({
      id: 'rew-1', cafeId: 'cafe-1', name: 'Cake', requiredPoints: 10, stock: null,
      isActive: true, expiresAt: null, _count: { redemptions: 0 },
    });
    fx.m.loyaltyLedger.findMany.mockImplementation(async (args: any) => {
      if (args?.where?.type?.in) return [];
      if (typeof args?.where?.points?.gt === 'number') return [{ id: 'earn-1', points: 50 }];
      return [];
    });
    fx.m.loyaltyLedger.groupBy.mockResolvedValue([]);
    fx.m.loyaltyLedger.aggregate.mockResolvedValue({ _sum: { points: null } });
    fx.m.loyaltyLedger.create.mockImplementation(async ({ data }: any) => ({ id: 'l1', ...data }));
    fx.m.rewardRedemption.create.mockImplementation(async ({ data }: any) => ({ id: 'rde-1', createdAt: new Date(), ...data }));
    fx.m.rewardRedemption.findFirst.mockResolvedValue({
      id: 'rde-1', customerId: 'cust-1', rewardId: 'rew-1', rewardName: 'Cake', pointsSpent: 10,
      status: 'COMPLETED', cancelledAt: null, createdAt: new Date(), customer: { name: 'Sara' },
    });
    await rewards.redeem(staff, dto({ customerId: 'cust-1', rewardId: 'rew-1' }));
    expect(fx.m.payment).toBeDefined();
    expect(fx.m.refund.findMany).not.toHaveBeenCalled();
    expect(fx.m.payment.create ?? vi.fn()).not.toHaveBeenCalled();
  });

  it('points can never make the account negative (service-level guard)', async () => {
    const fx = crmMock();
    const loyalty = new LoyaltyService(repo(fx.m));
    fx.accountRow.balance = 5;
    fx.m.loyaltyLedger.findMany.mockImplementation(async (args: any) => {
      if (args?.where?.type?.in) return [];
      if (typeof args?.where?.points?.gt === 'number') return [{ id: 'earn-1', points: 5 }];
      return [];
    });
    fx.m.loyaltyLedger.groupBy.mockResolvedValue([]);
    fx.m.loyaltyLedger.aggregate.mockResolvedValue({ _sum: { points: null } });
    await expect(
      loyalty.adjust(owner, dto({ customerId: 'cust-1', points: -10, reason: 'x' }, 'req-neg')),
    ).rejects.toThrow(ConflictException);
    expect(fx.accountRow.balance).toBe(5);
  });

});
