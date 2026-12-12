export type OrderEventType =
  | 'order.created'
  | 'order.confirmed'
  | 'order.preparing'
  | 'order.ready'
  | 'order.out_for_delivery'
  | 'order.delivered'
  | 'order.completed'
  | 'order.cancelled'
  | 'order.rejected';

export interface OrderEvent {
  type: OrderEventType;
  orderId: string;
  cafeId: string;
  userId: string;
  previousStatus?: string;
  newStatus: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}

export type OrderEventHandler = (event: OrderEvent) => Promise<void> | void;

export class OrderEventEmitter {
  private handlers: Map<OrderEventType, OrderEventHandler[]> = new Map();

  on(eventType: OrderEventType, handler: OrderEventHandler): void {
    const existing = this.handlers.get(eventType) ?? [];
    existing.push(handler);
    this.handlers.set(eventType, existing);
  }

  off(eventType: OrderEventType, handler: OrderEventHandler): void {
    const existing = this.handlers.get(eventType) ?? [];
    const index = existing.indexOf(handler);
    if (index !== -1) {
      existing.splice(index, 1);
    }
  }

  async emit(event: OrderEvent): Promise<void> {
    const handlers = this.handlers.get(event.type) ?? [];
    await Promise.all(handlers.map((handler) => handler(event)));
  }
}

export const orderEventEmitter = new OrderEventEmitter();