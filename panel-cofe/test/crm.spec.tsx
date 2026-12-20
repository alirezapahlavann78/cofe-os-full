import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const state = vi.hoisted(() => ({ manage: true, pathname: '/customers', params: { id: 'cust-1' } }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useParams: () => state.params,
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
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

import { ApiError, apiRequest } from '@/lib/api/client';
import CustomersPage from '@/app/customers/page';
import CustomerDetailPage from '@/app/customers/[id]/page';
import SegmentsPage from '@/app/customers/segments/page';
import SegmentDetailPage from '@/app/customers/segments/[id]/page';
import LoyaltyPage from '@/app/loyalty/page';
import LoyaltyPointsPage from '@/app/loyalty/points/page';
import LoyaltyTiersPage from '@/app/loyalty/tiers/page';
import LoyaltyRewardsPage from '@/app/loyalty/rewards/page';
import LoyaltyRedemptionsPage from '@/app/loyalty/redemptions/page';
import CrmAnalyticsPage from '@/app/crm/analytics/page';

const api = vi.mocked(apiRequest);

const paged = <T,>(data: T[]) => ({ data, meta: { page: 1, limit: 25, total: data.length, totalPages: 1 } });

const customer = {
  id: 'cust-1',
  name: 'سارا احمدی',
  phone: '09121112233',
  email: 'sara@example.com',
  notes: 'مشتری همیشگی',
  tags: ['vip'],
  status: 'ACTIVE',
  createdAt: '2026-11-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
  stats: {
    orderCount: 4,
    totalSpend: '480.00',
    averageOrderValue: '120.00',
    lastOrderAt: '2026-12-10T09:00:00.000Z',
    registeredAt: '2026-11-01T08:00:00.000Z',
    favoriteProductName: 'لاته',
    preferredBranchName: 'شعبه مرکزی',
  },
  pointsBalance: 48,
  tierName: 'نقره‌ای',
};

const orderRow = {
  id: 'order-9',
  status: 'COMPLETED',
  channel: 'POS',
  branchName: 'شعبه مرکزی',
  createdAt: '2026-12-10T09:00:00.000Z',
  total: '120.00',
  currency: 'IRT',
  paymentStatus: 'PAID',
  paidAmount: '120.00',
  refundedAmount: '0.00',
  refunds: [],
  items: [{ id: 'oi-1', productName: 'لاته', quantity: 2, unitPrice: '60.00', subtotal: '120.00' }],
};

const segment = {
  id: 'seg-1',
  name: 'پرخریدها',
  description: 'بالای ۳۰۰',
  conditions: { op: 'AND', conditions: [{ field: 'totalSpend', op: 'gte', value: '300' }] },
  isActive: true,
  sortOrder: 0,
  createdAt: '2026-12-01T08:00:00.000Z',
};

const ledgerEntry = {
  id: 'led-1',
  customerId: 'cust-1',
  customerName: 'سارا احمدی',
  type: 'EARN',
  points: 12,
  balanceAfter: 48,
  reason: 'purchase',
  availableAt: '2026-12-10T09:00:00.000Z',
  expiresAt: null,
  createdAt: '2026-12-10T09:00:00.000Z',
};

const tier = {
  id: 't-silver',
  name: 'نقره‌ای',
  sortOrder: 1,
  minSpend: '200.00',
  minOrders: 2,
  benefits: ['۵٪ تخفیف'],
  validityDays: 0,
  isActive: true,
};

const reward = {
  id: 'rew-1',
  name: 'کیک رایگان',
  description: 'یک برش کیک',
  requiredPoints: 40,
  stock: 5,
  isActive: true,
  expiresAt: null,
  redeemedCount: 2,
};

const redemption = {
  id: 'rde-1',
  customerId: 'cust-1',
  customerName: 'سارا احمدی',
  rewardId: 'rew-1',
  rewardName: 'کیک رایگان',
  pointsSpent: 40,
  status: 'COMPLETED',
  cancelledAt: null,
  createdAt: '2026-12-11T10:00:00.000Z',
};

const analytics = {
  range: { from: '2026-11-12T00:00:00.000Z', to: '2026-12-12T23:59:59.999Z' },
  totals: {
    totalCustomers: 12,
    newCustomers: 3,
    returningCustomers: 5,
    activeCustomers: 7,
    inactiveCustomers: 5,
    neverOrdered: 2,
  },
  rates: {
    repeatPurchaseRate: '0.42',
    retentionRate: '0.50',
    averageOrderValue: '110.50',
    customerLifetimeValue: '205.00',
    loyaltyParticipation: '0.67',
  },
  loyalty: { pointsIssued: 500, pointsRedeemed: 120, pointsExpired: 30, pointsOutstanding: 350, accounts: 8 },
  tierDistribution: [{ tier: 'نقره‌ای', count: 3 }, { tier: 'بدون سطح', count: 9 }],
  segmentDistribution: [{ segment: 'پرخریدها', count: 4 }],
  topCustomers: [{ id: 'cust-1', name: 'سارا احمدی', orderCount: 4, totalSpend: '480.00' }],
  acquisitionTrend: [{ day: '2026-12-01', count: 2 }],
  limitations: ['مشتریان فعال = کسانی که ۹۰ روز اخیر سفارش داشته‌اند (پنجره ۹۰ روزه).'],
};

function show(child: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}>{child}</QueryClientProvider>);
}

/** Body of the most recent call that carried one (mutations; GETs are skipped). */
function bodyOf(pathFragment = '', method = ''): Record<string, unknown> {
  const call = [...api.mock.calls].reverse().find((c) => {
    const init = c[1] as { body?: string; method?: string } | undefined;
    if (!init?.body) return false;
    if (pathFragment && !String(c[0]).includes(pathFragment)) return false;
    if (method && (init.method ?? 'POST') !== method) return false;
    return true;
  });
  const init = call?.[1] as { body?: string } | undefined;
  return init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : {};
}

beforeAll(() => {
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
  state.pathname = '/customers';
  state.params = { id: 'cust-1' };
  api.mockReset();
  api.mockImplementation(async (path: string) => {
    if (path.includes('/customers/segments/seg-1/statistics')) return { memberCount: 4, totalCustomers: 12 };
    if (path.includes('/customers/segments/seg-1/members')) return paged([customer]);
    if (path.endsWith('/customers/segments/seg-1') || path.includes('/customers/segments/seg-1?')) return segment;
    if (path.includes('/customers/segments')) return paged([segment]);
    if (path.includes('/customers/cust-1/orders')) return paged([orderRow]);
    if (path.includes('/customers/cust-1/tier')) return [];
    if (path.includes('/customers/cust-1')) return customer;
    if (path.includes('/customers?') || path.endsWith('/customers')) return paged([customer]);
    if (path.includes('/loyalty/settings')) return { earnRate: '1.0000', pointValue: '100.0000', minPurchase: '0.00', maxEarnPerOrder: 0, pendingDays: 0, expiryDays: 0, updatedAt: '2026-12-01T00:00:00.000Z' };
    if (path.includes('/loyalty/accounts')) return paged([{ customerId: 'cust-1', customerName: 'سارا احمدی', balance: 48, available: 40, pending: 8, earnedTotal: 60, redeemedTotal: 12, expiredTotal: 0, reversedTotal: 0 }]);
    if (path.includes('/loyalty/ledger')) return paged([ledgerEntry]);
    if (path.includes('/loyalty/rewards')) return { data: [reward] };
    if (path.includes('/loyalty/redemptions')) return paged([redemption]);
    if (path.includes('/loyalty/tiers/reorder')) return { data: [tier] };
    if (path.includes('/loyalty/tiers')) return { data: [tier] };
    if (path.includes('/crm/analytics')) return analytics;
    if (path.includes('/loyalty')) return { data: [] };
    throw new ApiError(404, { code: 'NOT_FOUND' });
  });
});

afterEach(() => {
  cleanup();
});

describe('crm panel: customer directory', () => {
  it('lists customers with status, orders and points', async () => {
    state.pathname = '/customers';
    show(<CustomersPage />);
    expect(await screen.findByText('سارا احمدی')).toBeTruthy();
    expect(screen.getByText(/برچسب: vip/)).toBeTruthy();
    expect(screen.getByText('4 سفارش')).toBeTruthy();
  });

  it('creates a customer with an idempotent requestId in the body', async () => {
    state.pathname = '/customers';
    show(<CustomersPage />);
    fireEvent.click(await screen.findByRole('button', { name: /ثبت مشتری/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/نام/), { target: { value: 'مینا' } });
    fireEvent.change(within(dialog).getByLabelText('تلفن'), { target: { value: '09351112233' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'ثبت مشتری' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/v1/customers', expect.objectContaining({ method: 'POST' })));
    const body = bodyOf();
    expect(body.name).toBe('مینا');
    expect(body.phone).toBe('09351112233');
    expect(String(body.requestId)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('filters the directory by search text', async () => {
    state.pathname = '/customers';
    show(<CustomersPage />);
    await screen.findByText('سارا احمدی');
    api.mockClear();
    fireEvent.change(screen.getByLabelText('جستجو'), { target: { value: 'مینا' } });
    await waitFor(() => expect(api).toHaveBeenCalledWith(expect.stringContaining('search=%D9%85%DB%8C%D9%86%D8%A7')));
  });

  it('shows the profile with statistics and order history', async () => {
    state.pathname = '/customers/cust-1';
    show(<CustomerDetailPage />);
    expect(await screen.findByText('سارا احمدی')).toBeTruthy();
    expect(await screen.findByText('480.00')).toBeTruthy();
    expect(await screen.findByText(/لاته ×2/)).toBeTruthy();
    expect(screen.getByText(/سطح: نقره‌ای/)).toBeTruthy();
  });

  it('manager deactivation asks for confirmation before PATCHing status', async () => {
    state.pathname = '/customers/cust-1';
    show(<CustomerDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'غیرفعال‌سازی' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأیید' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/api/v1/customers/cust-1/status', expect.objectContaining({ method: 'PATCH' })),
    );
    expect(bodyOf().status).toBe('INACTIVE');
    expect(String(bodyOf().requestId)).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('crm panel: segments', () => {
  it('lists segments and creates one with an AND condition tree', async () => {
    state.pathname = '/customers/segments';
    show(<SegmentsPage />);
    expect(await screen.findByText('پرخریدها')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /سگمنت جدید/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/نام/), { target: { value: 'تازه‌واردها' } });
    fireEvent.change(within(dialog).getByLabelText('مقدار'), { target: { value: '300' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'ذخیره سگمنت' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/v1/customers/segments', expect.objectContaining({ method: 'POST' })));
    const body = bodyOf();
    expect(body.name).toBe('تازه‌واردها');
    expect((body.conditions as { op: string }).op).toBe('AND');
    expect(String(body.requestId)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('shows member statistics and preview on the segment detail page', async () => {
    state.pathname = '/customers/segments/seg-1';
    state.params = { id: 'seg-1' };
    show(<SegmentDetailPage />);
    expect(await screen.findByText('پرخریدها')).toBeTruthy();
    expect(await screen.findByText('4')).toBeTruthy(); // memberCount KPI
    expect(await screen.findByText('سارا احمدی')).toBeTruthy();
    expect(screen.getByText(/مبلغ کل خرید/)).toBeTruthy();
  });

  it('requires manager confirmation to delete a segment', async () => {
    state.pathname = '/customers/segments';
    show(<SegmentsPage />);
    await screen.findByText('پرخریدها');
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/خود مشتریان حذف نمی‌شوند/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'حذف' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/api/v1/customers/segments/seg-1', expect.objectContaining({ method: 'DELETE' })),
    );
    expect(String(bodyOf().requestId)).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('crm panel: loyalty', () => {
  it('overview renders accounts and saves settings with numeric bodies', async () => {
    state.pathname = '/loyalty';
    show(<LoyaltyPage />);
    expect(await screen.findByText('سارا احمدی')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: /تنظیمات امتیاز/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/نرخ کسب/), { target: { value: '2.0000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'ذخیره تنظیمات' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/api/v1/loyalty/settings', expect.objectContaining({ method: 'PUT' })),
    );
    const body = bodyOf();
    expect(body.earnRate).toBe('2.0000');
    expect(typeof body.pendingDays).toBe('number');
  });

  it('ledger lists immutable entries and posts a manual adjustment', async () => {
    state.pathname = '/loyalty/points';
    show(<LoyaltyPointsPage />);
    expect(await screen.findByText('سارا احمدی')).toBeTruthy();
    expect((await screen.findAllByText('کسب امتیاز')).length).toBeGreaterThan(0);
    fireEvent.click(await screen.findByRole('button', { name: /اصلاح دستی امتیاز/ }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('option', { name: /سارا/ })).toBeTruthy());
    fireEvent.change(within(dialog).getByLabelText('مشتری'), { target: { value: 'cust-1' } });
    fireEvent.change(within(dialog).getByLabelText('امتیاز (منفی = کسر)'), { target: { value: '-50' } });
    fireEvent.change(within(dialog).getByLabelText(/دلیل/), { target: { value: 'جبران خطا' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'ثبت اصلاح' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/api/v1/loyalty/points/adjust', expect.objectContaining({ method: 'POST' })),
    );
    const body = bodyOf();
    expect(body.points).toBe(-50);
    expect(body.reason).toBe('جبران خطا');
    expect(String(body.requestId)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('maps backend POINTS_INSUFFICIENT to a Persian message', async () => {
    state.pathname = '/loyalty/points';
    show(<LoyaltyPointsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /اصلاح دستی امتیاز/ }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('option', { name: /سارا/ })).toBeTruthy());
    fireEvent.change(within(dialog).getByLabelText('مشتری'), { target: { value: 'cust-1' } });
    fireEvent.change(within(dialog).getByLabelText('امتیاز (منفی = کسر)'), { target: { value: '-500' } });
    fireEvent.change(within(dialog).getByLabelText(/دلیل/), { target: { value: 'x' } });
    api.mockImplementation(async (path: string) => {
      if (path.includes('/loyalty/ledger')) return paged([ledgerEntry]);
      if (path.includes('/customers')) return paged([customer]);
      throw new ApiError(409, { statusCode: 409, message: 'conflict', code: 'POINTS_INSUFFICIENT' });
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'ثبت اصلاح' }));
    expect(await screen.findByText('امتیاز کافی موجود نیست.')).toBeTruthy();
  });

  it('reorders tiers through PUT with the new id order', async () => {
    state.pathname = '/loyalty/tiers';
    const silver = tier;
    const gold = { ...tier, id: 't-gold', name: 'طلا', sortOrder: 2, minSpend: '1000.00', minOrders: 10, benefits: [] };
    api.mockImplementation(async (path: string) => {
      if (path.includes('/loyalty/tiers')) return { data: [silver, gold] };
      throw new ApiError(404, { code: 'NOT_FOUND' });
    });
    show(<LoyaltyTiersPage />);
    expect(await screen.findByText('نقره‌ای')).toBeTruthy();
    expect(screen.getByText('طلا')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'پایین' })[0]);
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/api/v1/loyalty/tiers/reorder', expect.objectContaining({ method: 'PUT' })),
    );
    expect(bodyOf().ids).toEqual(['t-gold', 't-silver']);
  });

  it('creates a reward and confirms deactivation with PATCH status', async () => {
    state.pathname = '/loyalty/rewards';
    show(<LoyaltyRewardsPage />);
    expect(await screen.findByText('کیک رایگان')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /جایزه جدید/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('نام *'), { target: { value: 'قهوه رایگان' } });
    fireEvent.change(within(dialog).getByLabelText(/امتیاز لازم/), { target: { value: '80' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'ذخیره' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/api/v1/loyalty/rewards', expect.objectContaining({ method: 'POST' })));
    expect(bodyOf().requiredPoints).toBe(80);

    // deactivation asks for confirmation
    fireEvent.click(screen.getByRole('button', { name: 'غیرفعال' }));
    const confirm = await screen.findByRole('dialog');
    expect(within(confirm).getByText(/سوابق قبلی دست‌نخورده/)).toBeTruthy();
    fireEvent.click(within(confirm).getByRole('button', { name: 'تأیید' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/api/v1/loyalty/rewards/rew-1/status', expect.objectContaining({ method: 'PATCH' })),
    );
    expect(bodyOf().isActive).toBe(false);
  });

  it('redeems a reward and cancels it with confirmation', async () => {
    state.pathname = '/loyalty/redemptions';
    show(<LoyaltyRedemptionsPage />);
    expect(await screen.findByText(/کیک رایگان/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: /صرف جایزه/ }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('option', { name: /سارا/ })).toBeTruthy());
    await waitFor(() => expect(within(dialog).getByRole('option', { name: /کیک رایگان/ })).toBeTruthy());
    fireEvent.change(within(dialog).getByLabelText('مشتری'), { target: { value: 'cust-1' } });
    fireEvent.change(within(dialog).getByLabelText('جایزه'), { target: { value: 'rew-1' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'صرف جایزه' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/api/v1/loyalty/redemptions', expect.objectContaining({ method: 'POST' })),
    );
    expect(bodyOf().rewardId).toBe('rew-1');
    expect(String(bodyOf().requestId)).toMatch(/^[0-9a-f-]{36}$/);

    fireEvent.click(screen.getByRole('button', { name: 'لغو' }));
    const confirm = await screen.findByRole('dialog');
    expect(within(confirm).getByText(/بازمی‌گردد/)).toBeTruthy();
    fireEvent.click(within(confirm).getByRole('button', { name: 'تأیید لغو' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/api/v1/loyalty/redemptions/rde-1/cancel', expect.objectContaining({ method: 'POST' })),
    );
  });
});

describe('crm panel: analytics', () => {
  it('renders documented metrics, distributions and limitations', async () => {
    state.pathname = '/crm/analytics';
    show(<CrmAnalyticsPage />);
    expect(await screen.findByText('کل مشتریان')).toBeTruthy();
    expect(await screen.findByText('12')).toBeTruthy();
    expect(await screen.findByText(/۴۲٪/)).toBeTruthy(); // repeat purchase rate 0.42
    expect(await screen.findByText('فعال (۹۰ روز اخیر)')).toBeTruthy();
    expect(await screen.findByText(/پنجره ۹۰ روزه/)).toBeTruthy(); // limitation text
    expect(screen.getByText('بدون سطح: ۹')).toBeTruthy();
    expect(screen.getByText(/سارا احمدی/)).toBeTruthy();
  });

  it('staff cannot see manager-only CRM actions', async () => {
    state.manage = false;
    state.pathname = '/loyalty/points';
    show(<LoyaltyPointsPage />);
    await screen.findByText('سارا احمدی');
    expect(screen.queryByRole('button', { name: /اصلاح دستی امتیاز/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /اجرای انقضا/ })).toBeNull();
  });
});
