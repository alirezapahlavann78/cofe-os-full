import type {
  DashboardSummary,
  OrderListResponseDto,
  OrderQuery,
  OrderResponseDto,
  UpdateOrderStatusDto,
} from '@cafe/contracts/orders';

export interface OrdersRepository {
  list(filters: OrderQuery): Promise<OrderListResponseDto>;
  get(id: string): Promise<OrderResponseDto>;
  updateStatus(id: string, input: UpdateOrderStatusDto): Promise<OrderResponseDto>;
  summary(): Promise<DashboardSummary>;
}
