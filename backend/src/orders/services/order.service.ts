import type { Checkout } from '@cafe/contracts';
import type { AuthUser, CafeRole } from '@cafe/contracts/auth';
import { type OrderQuery, OrderStatus, PaymentMethod } from '@cafe/contracts/orders';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { OrderEventEmitter } from '../../events/order-events';
import { ConsumptionService } from '../../inventory/consumption.service';
import { allowedStatuses, canTransition, getValidNextStatuses } from '../policies/order-transition.policy';
import { OrderRepository, OrderWithItems } from '../repositories/order.repository';

import { placeOrder } from './checkout';

interface CreateOrderInput {
  userId: string;
  cafeId: string;
  items: Array<{
    productId: string;
    quantity: number;
    modifiers?: Array<{ id: string; quantity?: number }>;
  }>;
  discount: string;
  deliveryFee: string;
  currency: string;
  paymentMethod: PaymentMethod;
  customerNote?: string;
  customerId?: string;
  estimatedPreparationTime: number;
}

@Injectable()
export class OrderService {
  constructor(
    private readonly orderRepository: OrderRepository,
    private readonly eventEmitter: OrderEventEmitter,
    private readonly consumption?: ConsumptionService,
  ) {}

  private validateMoney(value: Decimal, fieldName: string): void {
    if (value.isNaN()) {
      throw new BadRequestException(`${fieldName} must be a valid number`);
    }
    if (value.isNegative()) {
      throw new BadRequestException(`${fieldName} must not be negative`);
    }
    const scaled = value.mul(100);
    if (!scaled.equals(scaled.round())) {
      throw new BadRequestException(`${fieldName} must have at most 2 decimal places`);
    }
  }

  async checkout(cafeId: string, userId: string, input: Checkout) {
    const { order, created } = await placeOrder(this.orderRepository, cafeId, userId, input);
    if (created) await this.emitStatusEvent(order, OrderStatus.PENDING, OrderStatus.PENDING);
    return order;
  }

  async createOrder(input: CreateOrderInput): Promise<OrderWithItems> {
    if (input.items.length === 0) {
      throw new BadRequestException('Order must have at least one item');
    }

    for (const item of input.items) {
      if (item.quantity < 1 || !Number.isInteger(item.quantity)) {
        throw new BadRequestException('Item quantity must be a positive integer');
      }
    }

    // Legacy uncategorized products only. Configured menus must pass checkout validation.
    if (input.currency !== 'USD' || input.items.some((i) => i.modifiers?.length))
      throw new BadRequestException();
    const productIds = input.items.map((i) => i.productId);
    const products = await this.orderRepository.prisma.product.findMany({
      where: {
        id: { in: productIds },
        cafeId: input.cafeId,
        categoryId: null,
        currency: null,
        isActive: true,
        isAvailable: true,
        deletedAt: null,
      },
    });

    if (products.length !== productIds.length) {
      throw new BadRequestException('One or more products not found or unavailable');
    }

    // Calculate totals
    let subtotal = new Decimal(0);
    const orderItems: Array<{
      productId: string;
      productNameSnapshot: string;
      productImageSnapshot: string | null;
      unitPriceSnapshot: Decimal;
      quantity: number;
      modifiersSnapshot: Prisma.InputJsonValue;
      subtotal: Decimal;
    }> = [];

    for (const item of input.items) {
      const product = products.find((p) => p.id === item.productId)!;
      const unitPrice = new Decimal(product.basePrice.toString());
      const itemSubtotal = unitPrice.mul(item.quantity);
      subtotal = subtotal.add(itemSubtotal);

      orderItems.push({
        productId: product.id,
        productNameSnapshot: product.name,
        productImageSnapshot: product.imageUrl,
        unitPriceSnapshot: unitPrice,
        quantity: item.quantity,
        modifiersSnapshot: item.modifiers ?? [],
        subtotal: itemSubtotal,
      });
    }

    const discount = new Decimal(input.discount);
    const deliveryFee = new Decimal(input.deliveryFee);
    const total = subtotal.sub(discount).add(deliveryFee);

    this.validateMoney(subtotal, 'subtotal');
    this.validateMoney(discount, 'discount');
    this.validateMoney(deliveryFee, 'deliveryFee');
    this.validateMoney(total, 'total');

    if (total.isNegative()) {
      throw new BadRequestException('Total must not be negative');
    }

    if (!discount.isZero() || !deliveryFee.isZero() || total.gt('99999999.99'))
      throw new BadRequestException();
    // Optional CRM attribution: the customer must exist in this cafe and be active.
    let customerId: string | null = null;
    if (input.customerId) {
      const customer = await this.orderRepository.prisma?.customer.findFirst({
        where: { id: input.customerId, cafeId: input.cafeId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (!customer) throw new NotFoundException('CUSTOMER_NOT_FOUND');
      customerId = customer.id;
    }

    const order = await this.orderRepository.create(input.userId, input.cafeId, {
      status: OrderStatus.PENDING,
      subtotal,
      discount,
      deliveryFee,
      total,
      currency: input.currency,
      paymentMethod: input.paymentMethod,
      customerNote: input.customerNote ?? null,
      customerId,
      estimatedPreparationTime: input.estimatedPreparationTime,
      items: orderItems,
    });

    await this.eventEmitter.emit({
      type: 'order.created',
      orderId: order.id,
      cafeId: order.cafeId,
      userId: order.userId,
      newStatus: order.status,
      timestamp: new Date(),
    });

    return order;
  }

  async getOrderById(orderId: string, cafeId: string): Promise<OrderWithItems> {
    const order = await this.orderRepository.findByIdAndCafe(orderId, cafeId);
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }

  async getOrdersByCafe(
    cafeId: string,
    options: OrderQuery,
  ) {
    return this.orderRepository.findByCafe(cafeId, options);
  }

  async updateOrderStatus(
    orderId: string,
    cafeId: string,
    newStatus: OrderStatus,
    user: AuthUser,
    rejectionReason?: string,
    cafeRole?: CafeRole,
    expectedStatus?: OrderStatus,
  ): Promise<OrderWithItems> {
    const order = await this.orderRepository.findByIdAndCafe(orderId, cafeId);
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (expectedStatus && order.status !== expectedStatus) throw new ConflictException();
    // Check permissions
    this.checkOrderPermissions(user, order, newStatus, cafeRole);

    // Validate transition
    if (!canTransition(order.status, newStatus)) {
      const validNext = getValidNextStatuses(order.status);
      throw new BadRequestException(
        `Invalid status transition from ${order.status} to ${newStatus}. Valid next statuses: ${validNext.join(', ')}`,
      );
    }

    const rejection = newStatus === OrderStatus.REJECTED ? rejectionReason : undefined;
    let updatedOrder: OrderWithItems;
    const consume = this.consumption && newStatus === OrderStatus.PREPARING;
    if (consume && this.orderRepository.prisma && typeof this.orderRepository.prisma.$transaction === 'function') {
      // Status write and recipe consumption share one transaction; retries roll back or observe the already-updated order.
      updatedOrder = await this.orderRepository.prisma.$transaction(async (tx) => {
        const updated = await this.orderRepository.updateStatus(orderId, cafeId, newStatus, order.status, rejection, tx);
        await this.consumption!.consume(tx, cafeId, orderId, user.id);
        return updated;
      }, { timeout: 15000 });
    } else {
      updatedOrder = await this.orderRepository.updateStatus(orderId, cafeId, newStatus, order.status, rejection);
    }

    // Emit event
    await this.emitStatusEvent(updatedOrder, order.status, newStatus);

    return updatedOrder;
  }

  private checkOrderPermissions(user: AuthUser, order: OrderWithItems, newStatus: OrderStatus, cafeRole?: CafeRole): void {
    const role = cafeRole ?? user.roles[0];
    const isOwnerOrManager = role === 'CAFE_OWNER' || role === 'CAFE_MANAGER';
    const isBarista = role === 'BARISTA';
    const isStaff = role === 'CAFE_STAFF';

    // Owner/Manager can do all transitions
    if (isOwnerOrManager) {
      return;
    }

    // Barista can only move: CONFIRMED -> PREPARING, PREPARING -> READY
    if (isBarista) {
      const isAllowed = allowedStatuses(order.status, role).includes(newStatus);
      if (!isAllowed) {
        throw new ForbiddenException('Barista can only move orders from CONFIRMED to PREPARING or PREPARING to READY');
      }
      return;
    }

    // Staff read-only
    if (isStaff) {
      throw new ForbiddenException('Staff members have read-only access to orders');
    }

    throw new ForbiddenException('Insufficient permissions');
  }

  private async emitStatusEvent(order: OrderWithItems, previousStatus: OrderStatus, newStatus: OrderStatus): Promise<void> {
    const eventMap: Record<OrderStatus, () => Promise<void>> = {
      [OrderStatus.PENDING]: () => this.eventEmitter.emit({
        type: 'order.created',
        orderId: order.id,
        cafeId: order.cafeId,
        userId: order.userId,
        newStatus: order.status,
        timestamp: new Date(),
      }),
      [OrderStatus.CONFIRMED]: () => this.eventEmitter.emit({
        type: 'order.confirmed',
        orderId: order.id,
        cafeId: order.cafeId,
        userId: order.userId,
        previousStatus,
        newStatus,
        timestamp: new Date(),
      }),
      [OrderStatus.PREPARING]: () => this.eventEmitter.emit({
        type: 'order.preparing',
        orderId: order.id,
        cafeId: order.cafeId,
        userId: order.userId,
        previousStatus,
        newStatus,
        timestamp: new Date(),
      }),
      [OrderStatus.READY]: () => this.eventEmitter.emit({
        type: 'order.ready',
        orderId: order.id,
        cafeId: order.cafeId,
        userId: order.userId,
        previousStatus,
        newStatus,
        timestamp: new Date(),
      }),
      [OrderStatus.OUT_FOR_DELIVERY]: () => this.eventEmitter.emit({
        type: 'order.out_for_delivery',
        orderId: order.id,
        cafeId: order.cafeId,
        userId: order.userId,
        previousStatus,
        newStatus,
        timestamp: new Date(),
      }),
      [OrderStatus.DELIVERED]: () => this.eventEmitter.emit({
        type: 'order.delivered',
        orderId: order.id,
        cafeId: order.cafeId,
        userId: order.userId,
        previousStatus,
        newStatus,
        timestamp: new Date(),
      }),
      [OrderStatus.COMPLETED]: () => this.eventEmitter.emit({
        type: 'order.completed',
        orderId: order.id,
        cafeId: order.cafeId,
        userId: order.userId,
        previousStatus,
        newStatus,
        timestamp: new Date(),
      }),
      [OrderStatus.CANCELLED]: () => this.eventEmitter.emit({
        type: 'order.cancelled',
        orderId: order.id,
        cafeId: order.cafeId,
        userId: order.userId,
        previousStatus,
        newStatus,
        timestamp: new Date(),
      }),
      [OrderStatus.REJECTED]: () => this.eventEmitter.emit({
        type: 'order.rejected',
        orderId: order.id,
        cafeId: order.cafeId,
        userId: order.userId,
        previousStatus,
        newStatus,
        timestamp: new Date(),
      }),
    };

    const emitter = eventMap[newStatus];
    if (emitter) {
      await emitter();
    }
  }
}