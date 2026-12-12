import { apiRequest } from '@/lib/api/client';
import type { OrdersRepository } from '@/lib/orders/repository';
import type { OrderListResultVm, OrderDetailVm, OrderListFilters } from '@/types/frontend';
import type { OrderStatus, UpdateOrderStatusDto } from '@cafe/contracts';

function buildQuery(filters: OrderListFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.status && filters.status !== 'ALL') params.set('status', filters.status);
  if (filters.paymentMethod && filters.paymentMethod !== 'ALL') params.set('paymentMethod', filters.paymentMethod);
  if (filters.paymentStatus && filters.paymentStatus !== 'ALL') params.set('paymentStatus', filters.paymentStatus);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  if (filters.amountMin) params.set('amountMin', filters.amountMin);
  if (filters.amountMax) params.set('amountMax', filters.amountMax);
  if (filters.isDelivery !== null && filters.isDelivery !== undefined) params.set('isDelivery', String(filters.isDelivery));
  if (filters.page) params.set('page', String(filters.page));
  if (filters.limit) params.set('limit', String(filters.limit));
  return params;
}

function normalizePayment(raw: string): import('@/types/frontend').PaymentMethod {
  const map: Record<string, import('@/types/frontend').PaymentMethod> = {
    ONLINE: 'ONLINE',
    CASH: 'CASH',
    WALLET: 'WALLET',
    ONLINE_CARD: 'ONLINE',
    SNAPPAY: 'SNAPPAY',
    SNAPP_PAY: 'SNAPP_PAY',
    TARA: 'TARA',
    OTHER: 'OTHER',
  };
  return map[String(raw).toUpperCase()] ?? (raw as unknown as import('@/types/frontend').PaymentMethod);
}

function toDetailVm(raw: unknown): OrderDetailVm {
  const r = raw as Record<string, unknown>;
  const customer = r.customer as Record<string, unknown> | undefined;
  return {
    ...r,
    paymentMethod: normalizePayment(String(r.paymentMethod ?? 'OTHER')),
    customer: customer
      ? { id: String(customer.id), name: String(customer.name), email: customer.email ? String(customer.email) : null }
      : undefined,
    items: (r.items as Array<Record<string, unknown>> | undefined ?? []).map((it) => ({
      ...it,
      productImageSnapshot: it.productImageSnapshot ?? null,
    })),
  } as unknown as OrderDetailVm;
}

export const realOrdersRepository: OrdersRepository = {
  async list(filters: OrderListFilters): Promise<OrderListResultVm> {
    const params = buildQuery(filters);
    const data = await apiRequest<Record<string, unknown>>(`/api/v1/orders${params.toString() ? `?${params.toString()}` : ''}`);
    const rawItems = (data.data as Array<Record<string, unknown>> | undefined) ?? [];
    return {
      data: rawItems.map(toDetailVm),
      meta: (data.meta as OrderListResultVm['meta']) ?? { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  },

  async get(id: string): Promise<OrderDetailVm | null> {
    try {
      const data = await apiRequest<Record<string, unknown>>(`/api/v1/orders/${encodeURIComponent(id)}`);
      return toDetailVm(data);
    } catch (err: unknown) {
      if (err instanceof Error && (err as { status?: number }).status === 404) return null;
      throw err;
    }
  },

  async updateStatus(id: string, input: UpdateOrderStatusDto): Promise<OrderDetailVm> {
    const data = await apiRequest<{ status: OrderStatus; rejectionReason?: string }>(`/api/v1/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      next: { tags: [`order-${id}`] },
      body: JSON.stringify({ status: input.status, ...(input.rejectionReason ? { rejectionReason: input.rejectionReason } : {}) }),
    });
    void data;
    const res = await apiRequest<Record<string, unknown>>(`/api/v1/orders/${encodeURIComponent(id)}`);
    return toDetailVm(res);
  },

  async updateNote(id: string, note: string | null): Promise<OrderDetailVm> {
    const res = await apiRequest<Record<string, unknown>>(`/api/v1/orders/${encodeURIComponent(id)}/note`, {
      method: 'PATCH',
      body: JSON.stringify({ note }),
    });
    return toDetailVm(res);
  },
};
