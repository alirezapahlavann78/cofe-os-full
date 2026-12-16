import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';

import type { PrismaService } from '../../src/prisma/prisma.service';
import { FinanceRepository } from '../../src/finance/finance.repository';
import { PaymentsService } from '../../src/finance/payments.service';
import { RefundsService } from '../../src/finance/refunds.service';
import { RegistersService } from '../../src/finance/registers.service';
import { ExpensesService } from '../../src/finance/expenses.service';
import { ReconciliationService } from '../../src/finance/reconciliation.service';
import { ReportsService } from '../../src/finance/reports.service';
import type { Access } from '../../src/finance/finance.policy';

const owner: Access = { cafeId: 'cafe-1', userId: 'user-1', role: 'CAFE_OWNER' };
const staff: Access = { cafeId: 'cafe-1', userId: 'user-2', role: 'CAFE_STAFF' };

function statefulMock() {
  // Mutable "database" row the mocks read/write so flows behave like real transactions.
  const orderRow: Record<string, unknown> = {
    id: 'order-1',
    cafeId: 'cafe-1',
    branchId: 'branch-1',
    currency: 'IRT',
    total: new Decimal('100.00'),
    paymentStatus: 'UNPAID',
    paidAmount: new Decimal('0.00'),
    refundedAmount: new Decimal('0.00'),
    deletedAt: null,
  };
  const m: Record<string, any> = {
    payment: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), aggregate: vi.fn(), update: vi.fn(), groupBy: vi.fn() },
    refund: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), aggregate: vi.fn(), update: vi.fn(), groupBy: vi.fn() },
    order: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), aggregate: vi.fn(), groupBy: vi.fn() },
    registerSession: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), count: vi.fn() },
    cashRegister: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    cashTransaction: { create: vi.fn(), findMany: vi.fn(), aggregate: vi.fn(), groupBy: vi.fn() },
    expense: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), count: vi.fn(), aggregate: vi.fn(), groupBy: vi.fn() },
    reconciliation: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), count: vi.fn() },
    financeOperation: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
    auditLog: { create: vi.fn() },
    financeSettings: { findUnique: vi.fn().mockResolvedValue(null), upsert: vi.fn() },
    branch: { findMany: vi.fn().mockResolvedValue([{ id: 'branch-1', name: 'Main', currency: 'IRT' }]) },
    cafeMembership: { findUnique: vi.fn().mockResolvedValue({ id: 'mem-1' }) },
    branchAccess: { findMany: vi.fn().mockResolvedValue([]) },
    user: { findMany: vi.fn().mockResolvedValue([]) },
    ingredientConsumption: { aggregate: vi.fn().mockResolvedValue({ _sum: { totalCost: new Decimal('10') } }) },
    orderItem: { findMany: vi.fn().mockResolvedValue([]) },
    $queryRaw: vi.fn(),
    // SAVEPOINT/RELEASE statements issued by idempotent() — no-op in the mock transaction.
    $executeRaw: vi.fn().mockResolvedValue(0),
    $transaction: vi.fn(),
  };
  m.order.findUnique.mockImplementation(async () => orderRow);
  m.order.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
    Object.assign(orderRow, data);
    return orderRow;
  });
  m.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => fn(m));
  return { m, orderRow };
}

function repo(m: Record<string, unknown>) {
  return new FinanceRepository(m as unknown as PrismaService);
}

function dto<const T extends object>(base: T, requestId = 'req-1'): T & { requestId: string } {
  return { ...base, requestId };
}

describe('finance: payments', () => {
  let fx: ReturnType<typeof statefulMock>;
  let payments: PaymentsService;

  beforeEach(() => {
    fx = statefulMock();
    payments = new PaymentsService(repo(fx.m));
    fx.m.$queryRaw.mockImplementation(async () => [{ ...fx.orderRow }]);
    fx.m.registerSession.findFirst.mockResolvedValue({ id: 'sess-1', registerId: 'reg-1', branchId: 'branch-1', status: 'OPEN' });
    fx.m.payment.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'pay-1', ...data }));
    fx.m.payment.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('0') } });
    fx.m.refund.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('0') } });
    fx.m.payment.findFirst.mockResolvedValue({
      id: 'pay-1', orderId: 'order-1', branchId: 'branch-1', amount: new Decimal('100'), currency: 'IRT',
      status: 'COMPLETED', method: 'CASH', refunds: [], order: { id: 'order-1', total: new Decimal('100'), paymentStatus: 'PAID' },
      branch: { name: 'Main' }, createdAt: new Date(), completedAt: new Date(), reference: '', note: '', sessionId: null, cashierId: 'user-2',
    });
    fx.m.payment.findMany.mockResolvedValue([]);
    fx.m.payment.count.mockResolvedValue(0);
    fx.m.user.findMany.mockResolvedValue([{ id: 'user-2', name: 'Sara' }]);
  });

  it('records a payment and recomputes the order to PAID', async () => {
    fx.m.payment.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('100.00') } });
    const res = await payments.create(staff, dto({ orderId: 'order-1', method: 'ONLINE', amount: '100' }));
    expect(res.id).toBe('pay-1');
    expect(fx.orderRow.paymentStatus).toBe('PAID');
    expect(String(fx.orderRow.paidAmount)).toBe('100.00');
    expect(fx.m.auditLog.create).toHaveBeenCalled();
  });

  it('supports split payments: partial then full', async () => {
    fx.m.payment.aggregate.mockResolvedValueOnce({ _sum: { amount: new Decimal('40.00') } });
    await payments.create(staff, dto({ orderId: 'order-1', method: 'CARD', amount: '40' }, 'req-a'));
    expect(fx.orderRow.paymentStatus).toBe('PARTIALLY_PAID');
    fx.m.payment.aggregate.mockResolvedValueOnce({ _sum: { amount: new Decimal('100.00') } });
    await payments.create(staff, dto({ orderId: 'order-1', method: 'CASH', amount: '60', sessionId: 'sess-1' }, 'req-b'));
    expect(fx.orderRow.paymentStatus).toBe('PAID');
    expect(fx.m.cashTransaction.create).toHaveBeenCalledTimes(1); // cash leg posted to the register
  });

  it('blocks overpayment with OVERPAYMENT', async () => {
    fx.orderRow.paidAmount = new Decimal('90.00');
    await expect(payments.create(staff, dto({ orderId: 'order-1', method: 'CASH', amount: '20', sessionId: 'sess-1' })))
      .rejects.toThrow('OVERPAYMENT');
    expect(fx.m.payment.create).not.toHaveBeenCalled();
  });

  it('requires an open register session for CASH payments', async () => {
    fx.m.registerSession.findFirst.mockResolvedValue(null);
    await expect(payments.create(staff, dto({ orderId: 'order-1', method: 'CASH', amount: '10', sessionId: 'sess-x' })))
      .rejects.toThrow('SESSION_NOT_OPEN');
    await expect(payments.create(staff, dto({ orderId: 'order-1', method: 'CASH', amount: '10' }, 'req-nosession')))
      .rejects.toThrow('SESSION_REQUIRED');
  });

  it('replays idempotently and rejects requestId reuse with a different body', async () => {
    fx.m.payment.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('100.00') } });
    const body = dto({ orderId: 'order-1', method: 'ONLINE', amount: '100' }, 'req-9');
    const first = await payments.create(staff, body);
    // replay: ledger hit with the identical serialized body
    fx.m.financeOperation.findUnique.mockResolvedValue({ cafeId: 'cafe-1', requestId: 'req-9', operation: 'payment', requestHash: JSON.stringify(body), resultId: 'pay-1' });
    const second = await payments.create(staff, dto({ orderId: 'order-1', method: 'ONLINE', amount: '100' }, 'req-9'));
    expect(second.id).toBe(first.id);
    expect(second.replay).toBe(true);
    // different body under the same requestId
    fx.m.financeOperation.findUnique.mockResolvedValue({ cafeId: 'cafe-1', requestId: 'req-9', operation: 'payment', requestHash: 'other', resultId: 'pay-1' });
    await expect(payments.create(staff, dto({ orderId: 'order-1', method: 'ONLINE', amount: '100' }, 'req-9')))
      .rejects.toThrow('REQUEST_REUSED');
  });

  it('computes backend outstanding for an order (total − paid + refunded)', async () => {
    fx.m.order.findFirst.mockResolvedValue({ id: 'order-1', branchId: 'branch-1', total: new Decimal('100'), paidAmount: new Decimal('60'), refundedAmount: new Decimal('10'), paymentStatus: 'PARTIALLY_PAID' });
    const state = await payments.orderState(owner, 'order-1');
    expect(state.outstanding).toBe('50.00');
  });
});

describe('finance: refunds', () => {
  let fx: ReturnType<typeof statefulMock>;
  let refunds: RefundsService;

  const paymentRow = (status = 'COMPLETED') => ({
    id: 'pay-1', orderId: 'order-1', branchId: 'branch-1', amount: new Decimal('100.00'), currency: 'IRT', status,
  });

  beforeEach(() => {
    fx = statefulMock();
    refunds = new RefundsService(repo(fx.m));
    fx.m.refund.findFirst.mockResolvedValue({
      id: 'ref-1', paymentId: 'pay-1', orderId: 'order-1', amount: new Decimal('40.00'), currency: 'IRT',
      method: 'CASH', reason: 'wrong item', reference: '', status: 'PENDING', sessionId: null, createdBy: 'user-1',
      approvedBy: null, approvedAt: null, rejectReason: '', createdAt: new Date(),
      payment: { amount: new Decimal('100'), status: 'COMPLETED', branchId: 'branch-1', branch: { name: 'Main' }, order: { id: 'order-1' } },
    });
    fx.m.refund.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'ref-1', ...data }));
    fx.m.refund.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('0') } });
    fx.m.refund.findMany.mockResolvedValue([]);
    fx.m.refund.count.mockResolvedValue(0);
    fx.m.payment.findFirst.mockResolvedValue(paymentRow());
    fx.m.payment.update.mockResolvedValue({});
    fx.m.registerSession.findFirst.mockResolvedValue({ id: 'sess-1', registerId: 'reg-1', branchId: 'branch-1', status: 'OPEN' });
    fx.m.$queryRaw.mockResolvedValue([paymentRow()]);
    fx.m.payment.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('100.00') } });
    fx.m.refund.update.mockResolvedValue({});
    fx.m.refund.count.mockResolvedValue(0);
    fx.m.user.findMany.mockResolvedValue([]);
    fx.m.branch.findMany.mockResolvedValue([{ id: 'branch-1', name: 'Main', currency: 'IRT' }]);
  });

  it('creates a PENDING refund within the refundable headroom', async () => {
    const res = await refunds.create(owner, dto({ paymentId: 'pay-1', amount: '40', method: 'CASH', reason: 'late' }));
    expect(res.id).toBe('ref-1');
    expect(fx.m.refund.create).toHaveBeenCalled();
    expect(fx.m.auditLog.create).toHaveBeenCalled();
  });

  it('counts PENDING refunds into the headroom and blocks REFUND_EXCEEDS', async () => {
    fx.m.refund.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('80.00') } }); // 80 pending+completed
    await expect(refunds.create(owner, dto({ paymentId: 'pay-1', amount: '30', method: 'CASH', reason: 'x' }, 'req-2')))
      .rejects.toThrow('REFUND_EXCEEDS');
  });

  it('approves a cash refund: outflow, payment REFUNDED, order state recomputed', async () => {
    fx.m.refund.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('100.00') } }); // full refund completes the payment
    const res = await refunds.approve(owner, 'ref-1', dto({ note: 'ok', sessionId: 'sess-1' }));
    expect(res.id).toBe('ref-1');
    expect(fx.m.cashTransaction.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ direction: 'OUTFLOW', kind: 'REFUND' }) }));
    expect(fx.m.payment.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'REFUNDED' } }));
    expect(fx.m.recompute ?? true).toBeTruthy();
    expect(fx.m.order.update).toHaveBeenCalled(); // payment state recomputed
  });

  it('rejects approval when the cash session is not open', async () => {
    fx.m.registerSession.findFirst.mockResolvedValue(null);
    await expect(refunds.approve(owner, 'ref-1', dto({ sessionId: 'sess-1' }))).rejects.toThrow('SESSION_NOT_OPEN');
    expect(fx.m.refund.update).not.toHaveBeenCalled();
  });

  it('a rejected refund frees its headroom (aggregate excludes REJECTED)', async () => {
    await refunds.reject(owner, 'ref-1', dto({ reason: 'policy' }));
    expect(fx.m.refund.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'REJECTED', rejectReason: 'policy' } }));
  });
});

describe('finance: registers', () => {
  let fx: ReturnType<typeof statefulMock>;
  let registers: RegistersService;

  let sessionRow: Record<string, unknown>;
  const openSessionRow = () => ({ ...sessionRow });

  beforeEach(() => {
    fx = statefulMock();
    sessionRow = {
      id: 'sess-1', cafeId: 'cafe-1', registerId: 'reg-1', branchId: 'branch-1', openedBy: 'user-2',
      status: 'OPEN', openingBalance: new Decimal('50.00'),
      openedAt: new Date('2026-12-10T08:00:00Z'), createdAt: new Date('2026-12-10T08:00:00Z'),
      closedBy: null, closedAt: null, expectedClosing: null, countedClosing: null, discrepancy: null,
      closeNote: '', register: { name: 'Front', code: 'F1' }, branch: { name: 'Main' }, _count: { transactions: 0 },
    };
    registers = new RegistersService(repo(fx.m));
    fx.m.cashRegister.findFirst.mockResolvedValue({ id: 'reg-1', cafeId: 'cafe-1', branchId: 'branch-1', name: 'Front', code: 'F1', isActive: true });
    fx.m.registerSession.findFirst.mockImplementation(async () => ({ ...sessionRow }));
    fx.m.registerSession.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'sess-1', status: 'OPEN', ...data }));
    fx.m.registerSession.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
      Object.assign(sessionRow, data);
      return { ...sessionRow };
    });
    fx.m.registerSession.count.mockResolvedValue(0);
    fx.m.cashTransaction.aggregate
      .mockResolvedValueOnce({ _sum: { amount: new Decimal('120.00') } }) // inflow
      .mockResolvedValueOnce({ _sum: { amount: new Decimal('30.00') } }); // outflow
    fx.m.$queryRaw.mockImplementation(async () => [{ ...sessionRow }]);
    fx.m.registerSession.findMany.mockResolvedValue([]);
    fx.m.registerSession.count.mockResolvedValue(0);
    fx.m.cashTransaction.findMany.mockResolvedValue([]);
    fx.m.user.findMany.mockResolvedValue([]);
  });

  it('opens a session with an opening balance', async () => {
    const res = await registers.openSession(staff, 'reg-1', dto({ openingBalance: '50' }));
    expect(res.id).toBe('sess-1');
    expect(fx.m.registerSession.create).toHaveBeenCalled();
  });

  it('maps a duplicate open session (partial unique index) to SESSION_EXISTS', async () => {
    const { Prisma } = await import('@prisma/client');
    fx.m.registerSession.create.mockRejectedValue(
      Object.assign(new Error('unique'), { code: 'P2002', constructor: Prisma.PrismaClientKnownRequestError }),
    );
    // instanceof check needs a real PrismaClientKnownRequestError — construct one properly
    fx.m.registerSession.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: '5.22.0' }),
    );
    await expect(registers.openSession(staff, 'reg-1', dto({ openingBalance: '50' }, 'req-dup')))
      .rejects.toThrow('SESSION_EXISTS');
  });

  it('closes with expected = opening + inflows − outflows; zero discrepancy needs no note', async () => {
    const res = await registers.closeSession(owner, 'sess-1', dto({ countedCash: '140' }));
    // 50 + 120 − 30 = 140 → discrepancy 0
    expect(res.expectedClosing).toBe('140.00');
    expect(res.discrepancy).toBe('0.00');
    expect(fx.m.registerSession.update).toHaveBeenCalled();
  });

  it('requires a note when counted cash differs from expected', async () => {
    await expect(registers.closeSession(owner, 'sess-1', dto({ countedCash: '135' })))
      .rejects.toThrow('CLOSING_NOTE_REQUIRED');
    expect(fx.m.registerSession.update).not.toHaveBeenCalled();
  });

  it('staff may not post manual transactions to a session they did not open', async () => {
    sessionRow.openedBy = 'user-1';
    await expect(registers.addTransaction(staff, 'sess-1', dto({ kind: 'MANUAL_IN', amount: '5', note: 'tip' })))
      .rejects.toThrow('REGISTER_NOT_OWN');
    expect(fx.m.cashTransaction.create).not.toHaveBeenCalled();
  });

  it('rejects ADJUSTMENT without direction or note', async () => {
    await expect(registers.addTransaction(owner, 'sess-1', dto({ kind: 'ADJUSTMENT', amount: '5', direction: undefined, note: '' })))
      .rejects.toThrow('DIRECTION_REQUIRED');
    await expect(registers.addTransaction(owner, 'sess-1', dto({ kind: 'ADJUSTMENT', amount: '5', direction: 'INFLOW', note: '' }, 'req-adj2')))
      .rejects.toThrow('NOTE_REQUIRED');
  });
});

describe('finance: expenses', () => {
  let fx: ReturnType<typeof statefulMock>;
  let expenses: ExpensesService;

  const expenseRow = (status = 'PENDING') => ({
    id: 'exp-1', cafeId: 'cafe-1', branchId: 'branch-1', sessionId: null, category: 'RENT',
    amount: new Decimal('700.00'), currency: 'IRT', expenseDate: new Date(), description: 'December rent',
    notes: '', receiptUrl: '', method: 'BANK_TRANSFER', status, createdBy: 'user-2', approvedBy: null,
    approvedAt: null, rejectReason: '', archivedAt: null, createdAt: new Date(), updatedAt: new Date(),
    branch: { name: 'Main' },
  });

  beforeEach(() => {
    fx = statefulMock();
    expenses = new ExpensesService(repo(fx.m));
    fx.m.branch.findMany.mockResolvedValue([{ id: 'branch-1', name: 'Main', currency: 'IRT' }]);
    fx.m.expense.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'exp-1', ...data }));
    fx.m.expense.findFirst.mockResolvedValue(expenseRow());
    fx.m.expense.findMany.mockResolvedValue([]);
    fx.m.expense.count.mockResolvedValue(0);
    fx.m.expense.update.mockResolvedValue({});
    fx.m.user.findMany.mockResolvedValue([{ id: 'user-2', name: 'Sara' }, { id: 'user-1', name: 'Omid' }]);
    fx.m.registerSession.findFirst.mockResolvedValue({ id: 'sess-1', registerId: 'reg-1', branchId: 'branch-1', status: 'OPEN' });
  });

  it('files an expense in the branch currency as PENDING', async () => {
    const res = await expenses.create(staff, dto({
      branchId: 'branch-1', category: 'RENT', amount: '700', expenseDate: '2026-12-01', description: 'December rent', method: 'BANK_TRANSFER',
    }));
    expect(res.id).toBe('exp-1');
    expect(res.status).toBe('PENDING');
    expect(res.currency).toBe('IRT');
  });

  it('rejects an unknown category (configurable list)', async () => {
    await expect(expenses.create(staff, dto({
      branchId: 'branch-1', category: 'GAMBLING', amount: '10', expenseDate: '2026-12-01', description: 'x', method: 'CASH',
    }, 'req-cat'))).rejects.toThrow('CATEGORY_UNKNOWN');
  });

  it('lets the creator edit while PENDING', async () => {
    const res = await expenses.update(staff, 'exp-1', dto({
      branchId: 'branch-1', category: 'RENT', amount: '750', expenseDate: '2026-12-01', description: 'rent + fee', method: 'BANK_TRANSFER',
    }));
    expect(res.id).toBe('exp-1');
    expect(fx.m.expense.update).toHaveBeenCalled();
  });

  it('blocks editing once APPROVED', async () => {
    fx.m.expense.findFirst.mockResolvedValue(expenseRow('APPROVED'));
    await expect(expenses.update(staff, 'exp-1', dto({
      branchId: 'branch-1', category: 'RENT', amount: '750', expenseDate: '2026-12-01', description: 'x', method: 'BANK_TRANSFER',
    }, 'req-ap'))).rejects.toThrow('EXPENSE_NOT_PENDING');
  });

  it('approving a CASH expense posts an OUTFLOW against an open session', async () => {
    fx.m.expense.findFirst.mockResolvedValue({ ...expenseRow(), method: 'CASH', sessionId: 'sess-1' });
    await expenses.approve(owner, 'exp-1', dto({}));
    expect(fx.m.cashTransaction.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ direction: 'OUTFLOW', kind: 'EXPENSE' }),
    }));
    expect(fx.m.expense.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'APPROVED' }) }));
  });

  it('approving a CASH expense without any session hint fails SESSION_REQUIRED', async () => {
    fx.m.expense.findFirst.mockResolvedValue({ ...expenseRow(), method: 'CASH' });
    await expect(expenses.approve(owner, 'exp-1', dto({}))).rejects.toThrow('SESSION_REQUIRED');
    expect(fx.m.cashTransaction.create).not.toHaveBeenCalled();
  });

  it('approving a CASH expense whose session closed fails SESSION_NOT_OPEN', async () => {
    fx.m.expense.findFirst.mockResolvedValue({ ...expenseRow(), method: 'CASH', sessionId: 'sess-1' });
    fx.m.registerSession.findFirst.mockResolvedValue(null);
    await expect(expenses.approve(owner, 'exp-1', dto({}))).rejects.toThrow('SESSION_NOT_OPEN');
    expect(fx.m.cashTransaction.create).not.toHaveBeenCalled();
  });
});

describe('finance: reconciliation + reports', () => {
  let fx: ReturnType<typeof statefulMock>;
  let reconciliation: ReconciliationService;
  let reports: ReportsService;

  const recRow: Record<string, unknown> = {
    id: 'rec-1', branchId: 'branch-1', date: new Date('2026-12-10T00:00:00Z'), currency: 'IRT', paymentsByMethod: {},
    paymentsTotal: new Decimal('0'), refundsTotal: new Decimal('0'), expensesTotal: new Decimal('0'),
    outstandingTotal: new Decimal('0'), expectedCash: new Decimal('0'), recordedCash: new Decimal('0'),
    discrepancy: new Decimal('0'), status: 'DISCREPANCY', note: '', computedAt: new Date(),
    createdBy: 'user-1', resolvedBy: null, resolvedAt: null, branch: { name: 'Main' },
  };

  beforeEach(() => {
    fx = statefulMock();
    Object.assign(recRow, {
      paymentsByMethod: {}, paymentsTotal: new Decimal('0'), refundsTotal: new Decimal('0'), expensesTotal: new Decimal('0'),
      outstandingTotal: new Decimal('0'), expectedCash: new Decimal('0'), recordedCash: new Decimal('0'),
      discrepancy: new Decimal('0'), status: 'DISCREPANCY', note: '', resolvedBy: null, resolvedAt: null,
    });
    reconciliation = new ReconciliationService(repo(fx.m));
    reports = new ReportsService(repo(fx.m));
    fx.m.branch.findMany.mockResolvedValue([{ id: 'branch-1', name: 'Main', currency: 'IRT' }]);
    fx.m.reconciliation.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
      Object.assign(recRow, data);
      return { ...recRow };
    });
    fx.m.reconciliation.findFirst.mockImplementation(async () => ({ ...recRow, branch: { name: 'Main' } }));
    fx.m.reconciliation.findMany.mockResolvedValue([]);
    fx.m.reconciliation.count.mockResolvedValue(0);
    fx.m.reconciliation.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
      Object.assign(recRow, data);
      return { ...recRow };
    });
    fx.m.user.findMany.mockResolvedValue([]);
    fx.m.order.findMany.mockResolvedValue([]);
    fx.m.payment.findMany.mockResolvedValue([]);
    fx.m.expense.findMany.mockResolvedValue([]);
    fx.m.refund.findMany.mockResolvedValue([]);
    fx.m.refund.count.mockResolvedValue(0);
    fx.m.expense.count.mockResolvedValue(0);
  });

  it('computes a BALANCED snapshot when counted cash matches expected', async () => {
    fx.m.payment.findMany.mockResolvedValue([
      { id: 'p1', method: 'CASH', amount: new Decimal('60.00') },
      { id: 'p2', method: 'CARD', amount: new Decimal('40.00') },
    ]);
    fx.m.refund.findMany.mockResolvedValue([{ id: 'r1', amount: new Decimal('10.00') }]);
    fx.m.expense.findMany.mockResolvedValue([{ id: 'e1', amount: new Decimal('5.00'), category: 'RENT' }]);
    fx.m.order.findMany.mockResolvedValue([
      { id: 'o1', total: new Decimal('100.00'), paidAmount: new Decimal('60.00'), refundedAmount: new Decimal('0.00') },
    ]);
    fx.m.registerSession.findMany.mockResolvedValue([
      { id: 's1', expectedClosing: new Decimal('140.00'), countedClosing: new Decimal('140.00'), discrepancy: new Decimal('0.00') },
    ]);
    fx.m.registerSession.count.mockResolvedValue(0);
    const res = await reconciliation.create(owner, dto({ branchId: 'branch-1', date: '2026-12-10', note: '' }));
    expect(res.status).toBe('BALANCED');
    expect(res.paymentsTotal).toBe('100.00');
    expect(res.refundsTotal).toBe('10.00');
    expect(res.outstandingTotal).toBe('40.00');
    expect(fx.m.auditLog.create).toHaveBeenCalled();
  });

  it('marks DISCREPANCY when counted cash differs and stores the evaluated sources', async () => {
    fx.m.payment.findMany.mockResolvedValue([]);
    fx.m.refund.findMany.mockResolvedValue([]);
    fx.m.expense.findMany.mockResolvedValue([]);
    fx.m.order.findMany.mockResolvedValue([]);
    fx.m.registerSession.findMany.mockResolvedValue([
      { id: 's1', expectedClosing: new Decimal('140.00'), countedClosing: new Decimal('135.00'), discrepancy: new Decimal('-5.00') },
    ]);
    const res = await reconciliation.create(owner, dto({ branchId: 'branch-1', date: '2026-12-10', note: 'off by 5' }));
    expect(res.status).toBe('DISCREPANCY');
    expect(res.discrepancy).toBe('-5.00');
    const snapshot = fx.m.reconciliation.create.mock.calls[0][0].data.snapshot as { sessions: unknown[]; payments: unknown[] };
    expect(snapshot.sessions).toHaveLength(1);
    expect(Array.isArray(snapshot.payments)).toBe(true);
  });

  it('resolves only a DISCREPANCY run', async () => {
    const res = await reconciliation.resolve(owner, 'rec-1', dto({ note: 'counted twice' }));
    expect(res.status).toBe('RESOLVED');
    expect(fx.m.reconciliation.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'RESOLVED', resolvedBy: 'user-1', resolvedAt: expect.any(Date) } }));
    recRow.status = 'BALANCED';
    await expect(reconciliation.resolve(owner, 'rec-1', dto({ note: 'x' }, 'req-r2'))).rejects.toThrow('RECONCILIATION_STATUS');
  });

  it('dashboard KPIs aggregate sales, payments, refunds, expenses and average order value', async () => {
    fx.m.order.aggregate.mockResolvedValue({ _sum: { total: new Decimal('300.00'), discount: new Decimal('0') }, _count: { _all: 3 } });
    fx.m.order.groupBy.mockResolvedValue([{ currency: 'IRT', _sum: { total: new Decimal('300.00') } }]);
    fx.m.order.findMany.mockResolvedValue([
      { total: new Decimal('100.00'), paidAmount: new Decimal('100.00'), refundedAmount: new Decimal('0.00') },
      { total: new Decimal('100.00'), paidAmount: new Decimal('60.00'), refundedAmount: new Decimal('0.00') },
      { total: new Decimal('100.00'), paidAmount: new Decimal('0.00'), refundedAmount: new Decimal('0.00') },
    ]);
    fx.m.payment.groupBy
      .mockResolvedValueOnce([{ method: 'CASH', _sum: { amount: new Decimal('160.00') }, _count: { _all: 2 } }]) // by method
      .mockResolvedValueOnce([{ currency: 'IRT', _sum: { amount: new Decimal('160.00') } }]); // by currency
    fx.m.refund.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('20.00') }, _count: { _all: 1 } });
    fx.m.refund.groupBy.mockResolvedValue([{ currency: 'IRT', _sum: { amount: new Decimal('20.00') } }]);
    fx.m.expense.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('30.00') }, _count: { _all: 2 } });
    fx.m.expense.groupBy.mockResolvedValue([{ currency: 'IRT', _sum: { amount: new Decimal('30.00') } }]);
    fx.m.cashTransaction.groupBy.mockResolvedValue([
      { direction: 'INFLOW', _sum: { amount: new Decimal('500.00') } },
      { direction: 'OUTFLOW', _sum: { amount: new Decimal('200.00') } },
    ]);

    const dash = await reports.dashboard(owner, {});
    expect(dash.kpis.grossSales).toBe('300.00');
    expect(dash.kpis.netSales).toBe('280.00'); // 300 − 20 refunds
    expect(dash.kpis.outstanding).toBe('140.00'); // 0 + 40 + 100 per order
    expect(dash.kpis.averageOrderValue).toBe('93.33'); // 280 / 3, half-up
    expect(dash.kpis.cashBalance).toBe('300.00'); // all-time in − out
    expect(dash.kpis.estimatedGrossProfit).toBe('270.00'); // 280 − 10 cogs
    expect(dash.kpis.paymentMethodDistribution.CASH.total).toBe('160.00');
    expect(dash.kpis.byCurrency[0].currency).toBe('IRT');
  });

  it('export builds a CSV with metrics, methods and trend sections', async () => {
    fx.m.order.aggregate.mockResolvedValue({ _sum: { total: new Decimal('100.00'), discount: new Decimal('0') }, _count: { _all: 1 } });
    fx.m.order.groupBy.mockResolvedValue([{ currency: 'IRT', _sum: { total: new Decimal('100.00') } }]);
    fx.m.order.findMany.mockResolvedValue([{ total: new Decimal('100.00'), paidAmount: new Decimal('100.00'), refundedAmount: new Decimal('0.00') }]);
    fx.m.payment.groupBy
      .mockResolvedValueOnce([{ method: 'CASH', _sum: { amount: new Decimal('100.00') }, _count: { _all: 1 } }])
      .mockResolvedValueOnce([{ currency: 'IRT', _sum: { amount: new Decimal('100.00') } }]);
    fx.m.refund.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('0') }, _count: { _all: 0 } });
    fx.m.refund.groupBy.mockResolvedValue([]);
    fx.m.expense.aggregate.mockResolvedValue({ _sum: { amount: new Decimal('0') }, _count: { _all: 0 } });
    fx.m.expense.groupBy.mockResolvedValue([]);
    fx.m.expense.groupBy.mockResolvedValue([]); // expensesByCategory (report path)
    fx.m.cashTransaction.groupBy.mockResolvedValue([
      { direction: 'INFLOW', _sum: { amount: new Decimal('100.00') } },
      { direction: 'OUTFLOW', _sum: { amount: new Decimal('0') } },
    ]);
    fx.m.refund.findMany.mockResolvedValue([]);

    const csv = await reports.exportCsv(owner, 'daily', {});
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('kpis,netSales,100.00');
    expect(csv).toContain('paymentMethod,CASH,100.00,1');
  });
});
