import type { OrderListItem, OrderStatus } from '@cafe/contracts';

export type { OrderStatus } from '@cafe/contracts';

export type PaymentMethod = 'ONLINE' | 'CASH' | 'WALLET' | 'SNAPPAY' | 'SNAPP_PAY' | 'TARA' | 'CARD' | 'BANK_TRANSFER' | 'OTHER';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  ONLINE: 'درگاه آنلاین',
  CASH: 'نقدی',
  WALLET: 'کیف پول',
  SNAPPAY: 'سنپ‌پی',
  SNAPP_PAY: 'سنپ‌پی',
  TARA: 'ترا',
  CARD: 'کارت',
  BANK_TRANSFER: 'انتقال بانکی',
  OTHER: 'سایر',
};

export const PAYMENT_METHODS: PaymentMethod[] = ['ONLINE', 'CASH', 'WALLET', 'SNAPPAY', 'TARA', 'CARD', 'BANK_TRANSFER', 'OTHER'];

export type PaymentStatus = 'PAID' | 'PENDING' | 'FAILED' | 'CASH_ON_DELIVERY';

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PAID: 'پرداخت شده',
  PENDING: 'در انتظار پرداخت',
  FAILED: 'ناموفق',
  CASH_ON_DELIVERY: 'دریافت نقدی',
};

export interface CourierVm {
  name: string;
  avatar?: string | null;
  vehicle?: string;
  rating?: number;
  estimatedArrival?: string;
  currentLocation?: { lat: number; lng: number; address: string };
}

export interface OrderListVm extends Omit<OrderListItem, 'paymentMethod' | 'paymentStatus'> {
  paymentMethod: PaymentMethod;
  orderNumber?: string;
  deliveryAddress?: string | null;
  receiverName?: string | null;
  receiverPhone?: string | null;
  trackingNumber?: string | null;
  isDelivery?: boolean;
  paymentStatus?: PaymentStatus;
  courier?: CourierVm;
}

export interface OrderDetailVm extends OrderListVm {
  rejectionReason?: string | null;
}

export interface OrderMetaVm {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface OrderListResultVm {
  data: OrderListVm[];
  meta: OrderMetaVm;
}

export interface OrderListFilters {
  search?: string;
  status?: OrderStatus | 'ALL';
  paymentMethod?: PaymentMethod | 'ALL';
  paymentStatus?: PaymentStatus | 'ALL';
  dateFrom?: string;
  dateTo?: string;
  amountMin?: string;
  amountMax?: string;
  isDelivery?: boolean | null;
  page?: number;
  limit?: number;
}
