import type { CafeRole } from '@cafe/contracts/auth';
import type { OrderStatus } from '@cafe/contracts/orders';

export const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED', 'REJECTED'],
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  REJECTED: [],
};

export const TERMINAL_STATUSES: OrderStatus[] = ['COMPLETED', 'CANCELLED', 'REJECTED'];

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) {
    return false;
  }
  if (TERMINAL_STATUSES.includes(from)) {
    return false;
  }
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

export function getValidNextStatuses(status: OrderStatus): OrderStatus[] {
  return VALID_TRANSITIONS[status] ?? [];
}

export function isTerminalStatus(status: OrderStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}
export function allowedStatuses(status: OrderStatus, role: CafeRole): OrderStatus[] {
  const choices = getValidNextStatuses(status);
  if (role === 'CAFE_MANAGER' || role === 'CAFE_OWNER') return choices;
  if (role === 'BARISTA') return choices.filter((target) => target === 'PREPARING' || target === 'READY');
  return [];
}
