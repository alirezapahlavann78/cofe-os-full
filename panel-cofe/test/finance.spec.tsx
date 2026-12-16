import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const state = vi.hoisted(() => ({ manage: true }));

vi.mock('next/navigation', () => ({
  usePathname: () => '/finance',
  useParams: () => ({ id: 'rec-1' }),
}));
vi.mock('@/components/auth/SessionGate', () => ({
  useCafeRole: () => ({
    manage: state.manage,
    role: state.manage ? 'CAFE_OWNER' : 'CAFE_STAFF',
    identity: 'u1:cafe-1',
  }),
}));
vi.mock('@/lib/api/client', () => {
  class ApiError extends Error {
    status: number;
    body: unknown;
    constructor(status: number, body?: unknown) {
      super('api-error');
      this.status = status;
      this.body = body;
    }
  }
  return {
    ApiError,
    apiRequest: vi.fn(),
    apiText: vi.fn(),
    selectionKey: 'cafe.active',
    sessionApi: { me: vi.fn(), login: vi.fn(), logout: vi.fn() },
  };
});

import { ApiError, apiRequest, apiText } from '@/lib/api/client';
import FinanceOverview from '@/app/finance/page';
import PaymentsPage from '@/app/finance/payments/page';
import RefundsPage from '@/app/finance/refunds/page';
import SessionsPage from '@/app/finance/sessions/page';
import ExpensesPage from '@/app/finance/expenses/page';
import ReconciliationPage from '@/app/finance/reconciliation/page';
import FinanceReportsPage from '@/app/finance/reports/page';
import FinanceSettingsPage from '@/app/finance/settings/page';
import { OrderPaymentPanel } from '@/components/orders/OrderPayments';

const api = vi.mocked(apiRequest);
const text = vi.mocked(apiText);

const branches = [{ id: 'b1', name: 'شعبه مرکزی', currency: 'IRT', code: 'MAIN' }];

const dashboard = {
  range: { from: '2026-12-01', to: '2026-12-12' },
  branches: [{ id: 'b1', name: 'شعبه مرکزی', currency: 'IRT' }],
  kpis: {
    range: { from: '2026-12-01T00:00:00Z', to: '2026-12-13T00:00:00Z' },
    orderCount: 3,
    grossSales: '300.00',
    discounts: '0.00',
    refundsTotal: '20.00',
    netSales: '280.00',
    paymentsReceived: '160.00',
    paymentCount: 2,
    outstanding: '140.00',
    expensesApproved: '30.00',
    expenseCount: 2,
    estimatedCogs: '10.00',
    estimatedGrossProfit: '270.00',
    estimatedNetResult: '240.00',
    averageOrderValue: '93.33',
    cashBalance: '300.00',
    paymentMethodDistribution: { CASH: { total: '160.00', count: 2 } },
    byCurrency: [{ currency: 'IRT', grossSales: '300.00', paymentsReceived: '160.00', refundsTotal: '20.00', expensesApproved: '30.00' }],
  },
  trend: [{ date: '2026-12-10', sales: '100.00', payments: '60.00', orders: 1 }],
  recent: [{ type: 'PAYMENT', id: 'pay-1', amount: '60.00', label: 'CASH', status: 'COMPLETED', at: '2026-12-10T10:00:00Z', branchId: 'b1' }],
  currencyNote: 'IRT',
};

const payment = {
  id: 'pay-1', orderId: 'order-a', orderRef: 'order-a', orderTotal: '100.00', branchId: 'b1', branchName: 'شعبه مرکزی',
  sessionId: 'sess-1', cashierId: 'u2', cashierName: 'سارا', method: 'CASH', amount: '40.00', currency: 'IRT',
  status: 'COMPLETED', reference: '', note: '', refundTotal: '0.00', createdAt: '2026-12-10T10:00:00Z', completedAt: '2026-12-10T10:00:00Z',
};

const paged = <T,>(data: T[]) => ({ data, meta: { page: 1, limit: 25, total: data.length, totalPages: 1 } });

function show(child: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}>{child}</QueryClientProvider>);
}

beforeAll(() => {
  // jsdom in this workspace does not implement <dialog>.showModal — provide a minimal shim.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

beforeEach(() => {
  state.manage = true;
  localStorage.clear();
  api.mockReset();
  text.mockReset();
  text.mockResolvedValue('a,b\r\n1,2\r\n');
  api.mockImplementation(async (path: string) => {
    if (path.includes('inventory/branches')) return branches;
    if (path.includes('/finance/dashboard')) return dashboard;
    if (path.includes('/finance/payments/export')) return 'x';
    if (path.includes('/finance/payments?') || path.endsWith('/finance/payments')) return paged([payment]);
    if (path.includes('/finance/refunds')) return paged([{ id: 'ref-1', paymentId: 'pay-1', orderId: 'order-a', orderRef: 'order-a', branchId: 'b1', branchName: 'شعبه مرکزی', paymentAmount: '40.00', amount: '10.00', currency: 'IRT', method: 'CASH', reason: 'اشتباه', reference: '', status: 'PENDING', sessionId: null, createdBy: 'u1', approvedBy: null, approvedAt: null, rejectReason: '', createdAt: '2026-12-10T11:00:00Z' }]);
    if (path.includes('/finance/cash-registers/sessions')) return paged([{ id: 'sess-1', registerId: 'reg-1', registerName: 'صندوق جلو', registerCode: 'F1', branchId: 'b1', branchName: 'شعبه مرکزی', openedBy: 'u1', openedByName: 'مریم', openedAt: '2026-12-10T08:00:00Z', openingBalance: '50.00', status: 'OPEN', closedBy: null, closedAt: null, expectedClosing: null, countedClosing: null, discrepancy: null, closeNote: '', transactions: 2 }]);
    if (path.includes('/finance/cash-registers')) return paged([{ id: 'reg-1', name: 'صندوق جلو', code: 'F1', isActive: true, branchId: 'b1', branchName: 'شعبه مرکزی', openSession: null }]);
    if (path.includes('/finance/expenses')) return paged([{ id: 'exp-1', branchId: 'b1', branchName: 'شعبه مرکزی', sessionId: null, category: 'RENT', amount: '700.00', currency: 'IRT', expenseDate: '2026-12-01T00:00:00Z', description: 'اجاره آذر', notes: '', receiptUrl: '', method: 'BANK_TRANSFER', status: 'PENDING', createdBy: 'u2', createdByName: 'سارا', approvedBy: null, approvedByName: null, approvedAt: null, rejectReason: '', archived: false, archivedAt: null, createdAt: '2026-12-01T09:00:00Z', updatedAt: '2026-12-01T09:00:00Z' }]);
    if (path.includes('/finance/reconciliation')) return paged([{ id: 'rec-1', branchId: 'b1', branchName: 'شعبه مرکزی', date: '2026-12-10', currency: 'IRT', paymentsByMethod: { CASH: { total: '60.00', count: 1 } }, paymentsTotal: '60.00', refundsTotal: '0.00', expensesTotal: '0.00', outstandingTotal: '40.00', expectedCash: '140.00', recordedCash: '140.00', discrepancy: '0.00', status: 'BALANCED', note: '', computedAt: '2026-12-10T23:00:00Z', createdBy: 'u1', resolvedBy: null, resolvedAt: null }]);
    if (path.includes('/finance/reports/branches')) return { range: { from: '2026-12-01', to: '2026-12-12' }, rows: [{ branchId: 'b1', branchName: 'شعبه مرکزی', currency: 'IRT', orderCount: 3, grossSales: '300.00', netSales: '280.00', paymentsReceived: '160.00', refundsTotal: '20.00', expensesApproved: '30.00', estimatedGrossProfit: '270.00' }] };
    if (path.includes('/finance/reports/products')) return { range: { from: '2026-12-01', to: '2026-12-12' }, rows: [{ productId: 'p1', product: 'اسپرسو', quantity: 10, sales: '30.00', cost: null, profit: null, marginPct: null, costAvailable: false }], limitation: '1 product(s) have no recorded recipe cost — profit shown only where consumption exists' };
    if (path.includes('/finance/reports/')) {
      const kind = path.split('/finance/reports/')[1].split('?')[0];
      return {
        kind,
        range: { fromDay: '2026-12-10', toDay: '2026-12-10' },
        branches: [{ id: 'b1', name: 'شعبه مرکزی', currency: 'IRT' }],
        kpis: dashboard.kpis,
        trend: dashboard.trend,
        paymentsByMethod: { CASH: { total: '160.00', count: 2 } },
        expensesByCategory: [{ category: 'RENT', total: '30.00', count: 2 }],
        refunds: [{ id: 'ref-1', orderId: 'order-a', amount: '20.00', currency: 'IRT', method: 'CASH', reason: 'اشتباه', createdAt: '2026-12-10T11:00:00Z' }],
        limitation: 'estimated profit uses recorded recipe consumption costs; it is not an audited figure',
      };
    }
    if (path.includes('/finance/settings')) return { categories: ['RENT', 'UTILITIES', 'OTHER'], updatedAt: null };
    if (path.includes('orders/order-a/payments')) {
      return {
        orderId: 'order-a', orderRef: 'order-a', paymentStatus: 'PARTIALLY_PAID', total: '100.00', paidAmount: '40.00',
        refundedAmount: '0.00', outstanding: '60.00', payments: [payment],
      };
    }
    throw new ApiError(404, { code: 'NOT_FOUND' });
  });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('finance panel: dashboard and reports', () => {
  it('renders KPI cards from backend data with honest estimated labels', async () => {
    show(<FinanceOverview />);
    expect(await screen.findByText('فروش ناخالص')).toBeTruthy();
    expect(screen.getByText('سود تخمینی ناخالص')).toBeTruthy();
    expect(screen.getAllByText(/۳۰۰/).length).toBeGreaterThan(0);
    expect(screen.getByText('موجودی نقدی صندوق‌ها')).toBeTruthy();
  });

  it('shows the error state with retry when the dashboard request fails', async () => {
    api.mockImplementation(async (path: string) => {
      if (path.includes('inventory/branches')) return branches;
      throw new ApiError(500, {});
    });
    show(<FinanceOverview />);
    expect(await screen.findByText('دریافت اطلاعات انجام نشد.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'تلاش دوباره' })).toBeTruthy();
  });

  it('reports page shows payments-by-method and the cost limitation on products', async () => {
    show(<FinanceReportsPage />);
    expect(await screen.findByText('دریافتی به تفکیک روش پرداخت')).toBeTruthy();
    expect(screen.getAllByText('نقدی').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'سودمحصولات' }));
    expect(await screen.findByText(/no recorded recipe cost/)).toBeTruthy();
    expect(screen.getByText('بدون قیمت تمام‌شده معتبر')).toBeTruthy();
  });
});

describe('finance panel: payments and order recording', () => {
  it('lists payments with Persian method labels and CSV export', async () => {
    show(<PaymentsPage />);
    expect(await screen.findByText(/#order-a/)).toBeTruthy();
    expect(screen.getAllByText('نقدی').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /خروجی CSV/ }));
    await waitFor(() => {
      const call = text.mock.calls.find((c) => String(c[0]).includes('finance/payments/export'));
      expect(call?.[0]).toContain('branchId=b1');
    });
  });

  it('requires an explicit confirmation before recording a payment', async () => {
    show(<PaymentsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /ثبت پرداخت/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('شناسه سفارش'), { target: { value: 'order-a' } });
    fireEvent.change(within(dialog).getByLabelText('مبلغ'), { target: { value: '40' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'بررسی و تأیید' }));
    const confirm = await screen.findByText('تأیید ثبت پرداخت');
    expect(confirm).toBeTruthy();
    expect(screen.getByText(/قابل حذف نیست/)).toBeTruthy();
    // not posted yet — only after the explicit confirm click
    expect(api).not.toHaveBeenCalledWith('/api/v1/finance/payments', expect.anything());
    const confirmDialog = confirm.closest('dialog')!;
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'ثبت پرداخت' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/v1/finance/payments', expect.objectContaining({ method: 'POST' })));
  });

  it('surfaces the backend OVERPAYMENT rule as a Persian alert', async () => {
    api.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.includes('inventory/branches')) return branches;
      if (init?.method === 'POST') throw new ApiError(409, { code: 'OVERPAYMENT' });
      if (path.includes('/finance/payments')) return paged([payment]);
      throw new ApiError(404, {});
    });
    show(<PaymentsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /ثبت پرداخت/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('شناسه سفارش'), { target: { value: 'order-a' } });
    fireEvent.change(within(dialog).getByLabelText('مبلغ'), { target: { value: '999' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'بررسی و تأیید' }));
    const confirm = await screen.findByText('تأیید ثبت پرداخت');
    fireEvent.click(within(confirm.closest('dialog')!).getByRole('button', { name: 'ثبت پرداخت' }));
    expect(await screen.findByText(/مبلغ پرداخت از باقی‌مانده سفارش بیشتر است/)).toBeTruthy();
  });

  it('order payment panel shows backend outstanding and records a confirmed payment', async () => {
    show(<OrderPaymentPanel orderId="order-a" currency="IRT" />);
    expect(await screen.findByText('باقی‌مانده:')).toBeTruthy();
    expect(screen.getByText('پرداخت‌شده:')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /ثبت پرداخت \(تقسیمی مجاز\)/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('روش پرداخت'), { target: { value: 'ONLINE' } });
    fireEvent.change(within(dialog).getByLabelText('مبلغ'), { target: { value: '60' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'بررسی و تأیید' }));
    const confirm = await screen.findByText('تأیید ثبت پرداخت');
    fireEvent.click(within(confirm.closest('dialog')!).getByRole('button', { name: 'ثبت پرداخت' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/api/v1/finance/payments', expect.objectContaining({ method: 'POST' })),
    );
  });
});

describe('finance panel: refunds, sessions, expenses, reconciliation, settings', () => {
  it('shows approve/reject for a pending refund only for managers, with confirmation', async () => {
    show(<RefundsPage />);
    expect(await screen.findByText(/اشتباه/)).toBeTruthy();
    expect(await screen.findByRole('button', { name: /تأیید/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /تأیید/ }));
    const confirm = await screen.findByText('تأیید استرداد');
    expect(confirm).toBeTruthy();
    fireEvent.click(within(confirm.closest('dialog')!).getByRole('button', { name: 'تأیید و انجام استرداد' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/v1/finance/refunds/ref-1/approve', expect.objectContaining({ method: 'POST' })));
  });

  it('hides manager refund actions from staff', async () => {
    state.manage = false;
    show(<RefundsPage />);
    expect(await screen.findByText(/اشتباه/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /تأیید/ })).toBeNull();
  });

  it('closing a session demands counted cash and shows the backend note requirement', async () => {
    api.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.includes('inventory/branches')) return branches;
      if (init?.method === 'POST') throw new ApiError(400, { code: 'CLOSING_NOTE_REQUIRED' });
      if (path.includes('/finance/cash-registers/sessions')) {
        return paged([{ id: 'sess-1', registerId: 'reg-1', registerName: 'صندوق جلو', registerCode: 'F1', branchId: 'b1', branchName: 'شعبه مرکزی', openedBy: 'u1', openedByName: 'مریم', openedAt: '2026-12-10T08:00:00Z', openingBalance: '50.00', status: 'OPEN', closedBy: null, closedAt: null, expectedClosing: null, countedClosing: null, discrepancy: null, closeNote: '', transactions: 2 }]);
      }
      throw new ApiError(404, {});
    });
    show(<SessionsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'بستن شیفت' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('موجودی شمارش‌شده'), { target: { value: '135' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'بستن شیفت' }));
    expect(await screen.findByText(/یادداشت بستن شیفت الزامی است/)).toBeTruthy();
    expect(api).toHaveBeenCalledWith('/api/v1/finance/cash-registers/sessions/sess-1/close', expect.objectContaining({ method: 'POST' }));
  });

  it('expense form exposes required money fields and status pills are Persian', async () => {
    show(<ExpensesPage />);
    expect(await screen.findByText('اجاره آذر')).toBeTruthy();
    expect(screen.getAllByText('در انتظار تأیید').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /ثبت هزینه/ }));
    const dialog = await screen.findByRole('dialog');
    expect((within(dialog).getByLabelText('مبلغ (ارز شعبه)') as HTMLInputElement).required).toBe(true);
    expect((within(dialog).getByLabelText('شرح') as HTMLInputElement).required).toBe(true);
    expect((within(dialog).getByLabelText('تاریخ') as HTMLInputElement).required).toBe(true);
  });

  it('manager can approve an expense behind a confirmation dialog', async () => {
    show(<ExpensesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'تأیید' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/کسر خواهد شد|تأیید می‌شود/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأیید هزینه' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/v1/finance/expenses/exp-1/approve', expect.objectContaining({ method: 'POST' })));
  });

  it('reconciliation creation is confirmed before the snapshot is requested', async () => {
    show(<ReconciliationPage />);
    expect(await screen.findByRole('button', { name: /محاسبه امروز/ })).toBeTruthy();
    expect(screen.getAllByText(/مطابق|دارای مغایرت/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /محاسبه امروز/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'بررسی و تأیید' }));
    const confirm = await screen.findByText('تأیید محاسبه مغایرت');
    expect(screen.getByText(/قابل تغییر نیست/)).toBeTruthy();
    fireEvent.click(within(confirm.closest('dialog')!).getByRole('button', { name: 'محاسبه و ذخیره' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/v1/finance/reconciliation', expect.objectContaining({ method: 'POST' })));
  });

  it('settings list categories and save behind confirmation', async () => {
    show(<FinanceSettingsPage />);
    expect(await screen.findByText('RENT')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ویرایش دسته‌ها' }));
    fireEvent.click(await screen.findByRole('button', { name: 'ذخیره فهرست' }));
    const confirm = await screen.findByText('ذخیره دسته‌های هزینه');
    fireEvent.click(within(confirm.closest('dialog')!).getByRole('button', { name: 'ذخیره' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/api/v1/finance/settings', expect.objectContaining({ method: 'PUT' })),
    );
  });
});
