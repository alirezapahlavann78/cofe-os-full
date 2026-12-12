import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import Dashboard from '@/app/dashboard/page';
import Orders from '@/app/orders/page';
import Details from '@/app/orders/[id]/page';
import Kitchen from '@/app/kitchen/page';
import { ordersRepository } from '@/lib/orders/client';
import { formatMoney } from '@/lib/money';
import { POLL_MS } from '@/hooks/orders/useOrders';
vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'order-a' }) }));
vi.mock('@/lib/orders/client', () => ({
  ordersRepository: { list: vi.fn(), get: vi.fn(), summary: vi.fn(), updateStatus: vi.fn() },
}));
const api = vi.mocked(ordersRepository);
const order = {
  id: 'order-a',
  userId: 'u',
  customer: { id: 'u', name: 'کیان' },
  cafeId: 'a',
  cafeName: 'کافه',
  status: 'CONFIRMED',
  items: [
    {
      id: 'item',
      productId: 'p',
      productNameSnapshot: 'لاته',
      unitPriceSnapshot: '2.25',
      quantity: 2,
      modifiersSnapshot: [],
      subtotal: '4.50',
    },
  ],
  subtotal: '4.50',
  total: '4.50',
  deliveryFee: '0',
  discount: '0',
  currency: 'USD',
  paymentMethod: 'CASH',
  estimatedPreparationTime: 12,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  allowedStatuses: ['PREPARING'],
} as const;
const ticket = () =>
  structuredClone({
    ...order,
    items: order.items.map((i) => ({ ...i, modifiersSnapshot: [] })),
    allowedStatuses: [...order.allowedStatuses],
  });
const blank = { data: [], meta: { page: 1, limit: 15, total: 0, totalPages: 0 } };
function show(child: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(<QueryClientProvider client={client}>{child}</QueryClientProvider>);
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.useRealTimers();
});
it('shows skeleton, API failure and a retry rather than mock metrics', async () => {
  api.summary.mockRejectedValue(Error());
  api.list.mockResolvedValue(blank);
  show(<Dashboard />);
  expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
  fireEvent.click(await screen.findByText('تلاش دوباره'));
  await waitFor(() => expect(api.summary).toHaveBeenCalledTimes(2));
});
it('renders server metrics independently of the empty recent page', async () => {
  api.list.mockResolvedValue(blank);
  api.summary.mockResolvedValue({
    asOf: order.createdAt,
    today: 51,
    queue: { PENDING: 7, CONFIRMED: 1, PREPARING: 1, READY: 3 },
    overdue: 1,
    hourly: Array(24).fill(0),
    distribution: {
      PENDING: 7,
      CONFIRMED: 1,
      PREPARING: 1,
      READY: 3,
      COMPLETED: 39,
      CANCELLED: 0,
      REJECTED: 0,
      DELIVERED: 0,
      OUT_FOR_DELIVERY: 0,
    },
  });
  show(<Dashboard />);
  await screen.findByText('۳۹');
  expect(screen.getAllByText('۵۱')).toHaveLength(2);
  expect(screen.getByText('سفارشی پیدا نشد')).toBeTruthy();
});
it('pages through the API and resets page on filter changes', async () => {
  api.list.mockResolvedValue({ data: [ticket()], meta: { page: 1, limit: 15, total: 28, totalPages: 2 } });
  show(<Orders />);
  fireEvent.click(await screen.findByLabelText('صفحه بعد'));
  await waitFor(() => expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ page: 2 })));
  fireEvent.change(screen.getByLabelText('وضعیت'), { target: { value: 'READY' } });
  await waitFor(() =>
    expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ page: 1, status: 'READY' })),
  );
});
it('only displays permitted actions and submits the observed state', async () => {
  api.get.mockResolvedValue(ticket());
  api.updateStatus.mockResolvedValue({ ...ticket(), status: 'PREPARING' });
  show(<Details />);
  await screen.findByText('لاته');
  expect(screen.queryByText('لغو سفارش')).toBeNull();
  fireEvent.click(screen.getByText('شروع آماده‌سازی'));
  await waitFor(() =>
    expect(api.updateStatus).toHaveBeenCalledWith('order-a', {
      status: 'PREPARING',
      expectedStatus: 'CONFIRMED',
    }),
  );
});
it('renders four polled queues and keeps read-only tickets action free', async () => {
  vi.useFakeTimers();
  api.list.mockImplementation(async (q) =>
    q.status === 'CONFIRMED' ? { ...blank, data: [{ ...ticket(), allowedStatuses: [] }] } : blank,
  );
  show(<Kitchen />);
  await act(async () => vi.advanceTimersByTimeAsync(100));
  expect(screen.getByText('لاته')).toBeTruthy();
  expect(screen.queryByText('شروع آماده‌سازی')).toBeNull();
  expect(screen.getAllByText('صف خالی است')).toHaveLength(3);
  expect(api.list).toHaveBeenCalledTimes(4);
  await act(async () => vi.advanceTimersByTimeAsync(POLL_MS));
  expect(api.list).toHaveBeenCalledTimes(8);
});
it('preserves precision and currency without conversion', () => {
  expect(formatMoney('1234.50', 'USD')).toBe('۱٬۲۳۴٫۵۰ USD');
  expect(formatMoney('100', 'IRR')).toBe('۱۰۰ ریال');
  expect(formatMoney('100', 'IRT')).toBe('۱۰۰ تومان');
});
it('requires explicit confirmation and a reason for rejection', async () => {
  const showModal = vi.fn();
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: showModal });
  api.get.mockResolvedValue({ ...ticket(), status: 'PENDING', allowedStatuses: ['CANCELLED', 'REJECTED'] });
  api.updateStatus.mockResolvedValue({ ...ticket(), status: 'REJECTED', allowedStatuses: [] });
  show(<Details />);
  fireEvent.click(await screen.findByText('لغو سفارش'));
  expect(showModal).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText('انصراف'));
  fireEvent.click(screen.getByText('رد سفارش'));
  const confirm = screen.getByText('تأیید نهایی');
  fireEvent.click(confirm);
  expect(api.updateStatus).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('دلیل رد سفارش'), { target: { value: 'اتمام موجودی' } });
  fireEvent.click(confirm);
  await waitFor(() =>
    expect(api.updateStatus).toHaveBeenCalledWith('order-a', {
      expectedStatus: 'PENDING',
      status: 'REJECTED',
      rejectionReason: 'اتمام موجودی',
    }),
  );
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
});
