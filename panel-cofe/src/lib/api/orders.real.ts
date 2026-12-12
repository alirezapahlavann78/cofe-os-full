import type { OrdersRepository } from '@/lib/orders/repository';
import type {
  DashboardSummary,
  OrderListResponseDto,
  OrderResponseDto,
  OrderQuery,
  UpdateOrderStatusDto,
} from '@cafe/contracts/orders';
import { apiRequest } from './client';

const path = '/api/v1/orders';
export const realOrdersRepository: OrdersRepository = {
  summary: () => apiRequest<DashboardSummary>('/api/v1/dashboard/summary'),
  list: (filters: OrderQuery) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters))
      if (value !== undefined && value !== '') params.set(key, String(value));
    return apiRequest<OrderListResponseDto>(`${path}?${params}`);
  },
  get: (id: string) => apiRequest<OrderResponseDto>(`${path}/${encodeURIComponent(id)}`),
  updateStatus: (id: string, input: UpdateOrderStatusDto) =>
    apiRequest<OrderResponseDto>(`${path}/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
};
