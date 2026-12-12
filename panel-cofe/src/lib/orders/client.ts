import { realOrdersRepository } from '@/lib/api/orders.real';
import { mockOrdersRepository } from '@/lib/orders/mock';
import type { OrdersRepository } from '@/lib/orders/repository';
import type { OrderListFilters, OrderListResultVm, OrderDetailVm } from '@/types/frontend';
import type { UpdateOrderStatusDto } from '@cafe/contracts';

const mockFallbackEnabled = process.env.NEXT_PUBLIC_MOCK_FALLBACK !== '0';

async function withFallback<T>(real: () => Promise<T>, mock: () => Promise<T>): Promise<T> {
  if (!mockFallbackEnabled) return real();
  try {
    return await real();
  } catch {
    return mock();
  }
}

export const ordersRepository: OrdersRepository = {
  list: (filters: OrderListFilters): Promise<OrderListResultVm> => withFallback(() => realOrdersRepository.list(filters), () => mockOrdersRepository.list(filters)),
  get: (id: string): Promise<OrderDetailVm | null> => withFallback(() => realOrdersRepository.get(id), () => mockOrdersRepository.get(id)),
  updateStatus: (id: string, input: UpdateOrderStatusDto): Promise<OrderDetailVm> => withFallback(() => realOrdersRepository.updateStatus(id, input), () => mockOrdersRepository.updateStatus(id, input)),
  updateNote: (id: string, note: string | null): Promise<OrderDetailVm> => withFallback(() => realOrdersRepository.updateNote(id, note), () => mockOrdersRepository.updateNote(id, note)),
};
