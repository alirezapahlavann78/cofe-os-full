export const OrderStatus = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  PREPARING: 'PREPARING',
  READY: 'READY',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  REJECTED: 'REJECTED',
} as const;

export const ORDER_STATUSES = [
  OrderStatus.PENDING,
  OrderStatus.CONFIRMED,
  OrderStatus.PREPARING,
  OrderStatus.READY,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERED,
  OrderStatus.COMPLETED,
  OrderStatus.CANCELLED,
  OrderStatus.REJECTED,
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PaymentMethod = {
  ONLINE: 'ONLINE',
  CASH: 'CASH',
  WALLET: 'WALLET',
  SNAPP_PAY: 'SNAPP_PAY',
  TARA: 'TARA',
  CARD: 'CARD',
  BANK_TRANSFER: 'BANK_TRANSFER',
  OTHER: 'OTHER',
} as const;

export const PAYMENT_METHODS = [
  PaymentMethod.ONLINE,
  PaymentMethod.CASH,
  PaymentMethod.WALLET,
  PaymentMethod.SNAPP_PAY,
  PaymentMethod.TARA,
  PaymentMethod.CARD,
  PaymentMethod.BANK_TRANSFER,
  PaymentMethod.OTHER,
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type Money = `${number}`;

export interface OrderModifierSnapshot {
  id: string;
  name: string;
  price: Money;
  quantity?: number;
}

export interface OrderItem {
  note?: string | null;
  variantSnapshot?: { name: string; price: string } | null;
  id: string;
  productId: string;
  productNameSnapshot: string;
  productImageSnapshot?: string | null;
  unitPriceSnapshot: Money;
  quantity: number;
  modifiersSnapshot: OrderModifierSnapshot[];
  subtotal: Money;
}

export interface Order {
  channel?: import('./catalog').Channel | null;
  tableName?: string | null;
  allowedStatuses?: OrderStatus[];
  rejectionReason?: string | null;
  id: string;
  userId: string;
  cafeId: string;
  cafeName: string;
  items: OrderItem[];
  subtotal: Money;
  discount: Money;
  deliveryFee: Money;
  total: Money;
  currency: string;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  customerNote?: string | null;
  estimatedPreparationTime: number;
  createdAt: string;
  updatedAt: string;
  orderNumber?: string;
  paymentStatus?: 'PAID' | 'CASH' | 'PENDING';
  completedAt?: string | null;
}

export interface OrderCustomer {
  id: string;
  name: string;
  email?: string | null;
}

export interface OrderListItem extends Order {
  customer: OrderCustomer;
}

export interface OrderListResponseDto {
  data: OrderListItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreateOrderItemDto {
  productId: string;
  quantity: number;
  modifiers?: Array<{
    id: string;
    quantity?: number;
  }>;
}

export interface CreateOrderDto {
  cafeId: string;
  items: CreateOrderItemDto[];
  discount: Money;
  deliveryFee: Money;
  currency: string;
  paymentMethod: PaymentMethod;
  customerNote?: string;
  estimatedPreparationTime: number;
}

export interface UpdateOrderStatusDto {
  expectedStatus?: OrderStatus;
  status: OrderStatus;
  rejectionReason?: string;
}

export type OrderResponseDto = OrderListItem;

export const OPERATIONS_ZONE = 'Asia/Tehran';
export const KITCHEN_STATUSES = ['PENDING', 'CONFIRMED', 'PREPARING', 'READY'] as const;
export interface OrderQuery {
  page: number;
  limit: number;
  search?: string;
  status?: OrderStatus;
  dateFrom?: string;
  dateTo?: string;
  sort?: 'newest' | 'oldest';
  paymentMethod?: PaymentMethod;
  cafeId?: string;
}
export interface DashboardSummary {
  asOf: string;
  today: number;
  hourly: number[];
  distribution: Record<OrderStatus, number>;
  queue: Record<(typeof KITCHEN_STATUSES)[number], number>;
  overdue: number;
}
