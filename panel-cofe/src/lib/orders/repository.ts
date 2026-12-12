import type { OrderListFilters, OrderListResultVm, OrderDetailVm } from '@/types/frontend';
import type { UpdateOrderStatusDto } from '@cafe/contracts';

export interface OrdersRepository {
  list(filters: OrderListFilters): Promise<OrderListResultVm>;
  get(id: string): Promise<OrderDetailVm | null>;
  updateStatus(id: string, input: UpdateOrderStatusDto): Promise<OrderDetailVm>;
  updateNote(id: string, note: string | null): Promise<OrderDetailVm>;
}

export type { OrderListFilters, OrderListResultVm, OrderDetailVm };
export type { OrderStatus } from '@cafe/contracts';
