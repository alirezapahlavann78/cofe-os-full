import type { OrderStatus, UpdateOrderStatusDto } from '@cafe/contracts';

export { ORDER_STATUSES } from '@cafe/contracts';
export type { OrderStatus } from '@cafe/contracts';

export interface StatusConfig {
  label: string;
  icon: string;
  color: string;
  bg: string;
  border: string;
  completedIcon: string;
}

export const ACTIVE_CHAIN: OrderStatus[] = [
  'PENDING',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'COMPLETED',
];

export const TERMINAL_STATUSES: OrderStatus[] = ['COMPLETED', 'CANCELLED', 'REJECTED'];

export const STATUS_CONFIG: Record<OrderStatus, StatusConfig> = {
  PENDING: {
    label: 'در انتظار تأیید',
    icon: 'clock',
    color: '#F59E0B',
    bg: '#FFFBEB',
    border: '#FDE68A',
    completedIcon: 'check',
  },
  CONFIRMED: {
    label: 'تأیید شده',
    icon: 'clipboard-check',
    color: '#2563EB',
    bg: '#EFF6FF',
    border: '#BFDBFE',
    completedIcon: 'check',
  },
  PREPARING: {
    label: 'در حال آماده‌سازی',
    icon: 'chef-hat',
    color: '#7C3AED',
    bg: '#F5F3FF',
    border: '#DDD6FE',
    completedIcon: 'check',
  },
  READY: {
    label: 'آماده',
    icon: 'package-check',
    color: '#0369A1',
    bg: '#ECFEFF',
    border: '#A5F1FA',
    completedIcon: 'check',
  },
  OUT_FOR_DELIVERY: {
    label: 'در حال تحویل',
    icon: 'truck',
    color: '#0D9488',
    bg: '#EEFDF9',
    border: '#A7E3D4',
    completedIcon: 'check',
  },
  DELIVERED: {
    label: 'تحویل داده شده',
    icon: 'home',
    color: '#16A34A',
    bg: '#F0FDF4',
    border: '#BBF7D0',
    completedIcon: 'check',
  },
  COMPLETED: {
    label: 'تکمیل شده',
    icon: 'circle-check-big',
    color: '#16A34A',
    bg: '#F0FDF4',
    border: '#BBF7D0',
    completedIcon: 'circle-check-big',
  },
  CANCELLED: {
    label: 'لغو شده',
    icon: 'ban',
    color: '#DC2626',
    bg: '#FEF2F2',
    border: '#FECACA',
    completedIcon: 'ban',
  },
  REJECTED: {
    label: 'رد شده',
    icon: 'x-octagon',
    color: '#DC2626',
    bg: '#FEF2F2',
    border: '#FECACA',
    completedIcon: 'x-octagon',
  },
} as const;

export const CANCELLABLE_STATUSES: OrderStatus[] = ['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'];
export const REJECTABLE_STATUSES: OrderStatus[] = ['PENDING'];

const NEXT_: Record<OrderStatus, OrderStatus | null> = {
  PENDING: 'CONFIRMED',
  CONFIRMED: 'PREPARING',
  PREPARING: 'READY',
  READY: 'OUT_FOR_DELIVERY',
  OUT_FOR_DELIVERY: 'DELIVERED',
  DELIVERED: 'COMPLETED',
  COMPLETED: null,
  CANCELLED: null,
  REJECTED: null,
};

export type OrderAction =
  | 'CONFIRM'
  | 'PREPARE'
  | 'MARK_READY'
  | 'SEND_OUT'
  | 'MARK_DELIVERED'
  | 'COMPLETE'
  | 'CANCEL'
  | 'REJECT';

const ACTION_NEXT: Record<OrderAction, OrderStatus> = {
  CONFIRM: 'CONFIRMED',
  PREPARE: 'PREPARING',
  MARK_READY: 'READY',
  SEND_OUT: 'OUT_FOR_DELIVERY',
  MARK_DELIVERED: 'DELIVERED',
  COMPLETE: 'COMPLETED',
  CANCEL: 'CANCELLED',
  REJECT: 'REJECTED',
};

export const ACTION_LABELS: Record<OrderAction, string> = {
  CONFIRM: 'تأیید سفارش',
  PREPARE: 'شروع آماده‌سازی',
  MARK_READY: 'آماده شد',
  SEND_OUT: 'ارسال با پیک',
  MARK_DELIVERED: 'تحویل داده شد',
  COMPLETE: 'تکمیل شده',
  CANCEL: 'لغو سفارش',
  REJECT: 'رد سفارش',
};

export function isTerminal(status: OrderStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  if (isTerminal(from)) return false;
  return NEXT_[from] === to || (to === 'CANCELLED' && CANCELLABLE_STATUSES.includes(from)) || (to === 'REJECTED' && REJECTABLE_STATUSES.includes(from));
}

export interface ValidTransition {
  action: OrderAction;
  to: OrderStatus;
  label: string;
}

export function getValidTransitions(status: OrderStatus): ValidTransition[] {
  if (isTerminal(status)) return [];
  const next = NEXT_[status];
  const out: ValidTransition[] = [];
  if (next) {
    const action = (Object.keys(ACTION_NEXT) as OrderAction[]).find((a) => ACTION_NEXT[a] === next);
    if (action) out.push({ action, to: next, label: ACTION_LABELS[action] });
  }
  if (CANCELLABLE_STATUSES.includes(status)) {
    out.push({ action: 'CANCEL', to: 'CANCELLED', label: ACTION_LABELS.CANCEL });
  }
  if (REJECTABLE_STATUSES.includes(status)) {
    out.push({ action: 'REJECT', to: 'REJECTED', label: ACTION_LABELS.REJECT });
  }
  return out;
}

export function canCancel(status: OrderStatus, roles: string[] = ['CAFE_MANAGER', 'CAFE_OWNER', 'BARISTA']): boolean {
  if (!CANCELLABLE_STATUSES.includes(status)) return false;
  if (status === 'PENDING') return roles.length > 0;
  return true;
}

export function canReject(status: OrderStatus, roles: string[] = ['CAFE_MANAGER', 'CAFE_OWNER']): boolean {
  return REJECTABLE_STATUSES.includes(status) && roles.length > 0;
}

export function toUpdateDto(status: OrderStatus, rejectionReason?: string): UpdateOrderStatusDto {
  const dto: UpdateOrderStatusDto = { status };
  if (status === 'REJECTED' && rejectionReason) dto.rejectionReason = rejectionReason;
  return dto;
}

export function statusStep(status: OrderStatus): number {
  const i = ACTIVE_CHAIN.indexOf(status);
  return i === -1 ? -1 : i;
}

export function sortStatusesByPolicy(statuses: OrderStatus[]): OrderStatus[] {
  return [...statuses].sort((a, b) => statusStep(a) - statusStep(b));
}
