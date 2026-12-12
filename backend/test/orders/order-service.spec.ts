import { describe, it, expect, beforeEach, vi } from 'vitest';
import { OrderService } from '../../src/orders/services/order.service';
import { OrderRepository } from '../../src/orders/repositories/order.repository';
import { OrderEventEmitter } from '../../src/events/order-events';
import { OrderStatus, PaymentMethod } from '@cafe/contracts/orders';
import { Decimal } from '@prisma/client/runtime/library';

const mockPrisma = {
  product: {
    findMany: vi.fn(),
  },
  order: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    update: vi.fn(),
  },
};

import { PrismaService } from '../../src/prisma/prisma.service';

function createMockPrismaService(): PrismaService {
  const ps = new PrismaService();
  return Object.assign(ps, mockPrisma) as PrismaService;
}

describe('OrderService', () => {
  let orderService: OrderService;
  let orderRepository: OrderRepository;

  beforeEach(() => {
    vi.clearAllMocks();
    orderRepository = new OrderRepository(createMockPrismaService());
    const eventEmitter = new OrderEventEmitter();
    orderService = new OrderService(orderRepository, eventEmitter);
  });

  describe('createOrder', () => {
    it('should create order with valid items', async () => {
      const products = [
        { id: 'prod-1', cafeId: 'cafe-1', name: 'Espresso', basePrice: new Decimal('3.50'), imageUrl: null, isAvailable: true, deletedAt: null },
      ];
      mockPrisma.product.findMany.mockResolvedValue(products);
      mockPrisma.order.create.mockResolvedValue({
        id: 'order-1',
        userId: 'user-1',
        cafeId: 'cafe-1',
        status: OrderStatus.PENDING,
        subtotal: new Decimal('3.50'),
        discount: new Decimal('0'),
        deliveryFee: new Decimal('0'),
        total: new Decimal('3.50'),
        currency: 'USD',
        paymentMethod: PaymentMethod.ONLINE,
        customerNote: null,
        estimatedPreparationTime: 0,
        items: [],
        cafe: { id: 'cafe-1', name: 'Cafe' },
        user: { id: 'user-1', name: 'User', email: 'user@test.com' },
      });

      const result = await orderService.createOrder({
        userId: 'user-1',
        cafeId: 'cafe-1',
        items: [{ productId: 'prod-1', quantity: 1 }],
        discount: '0',
        deliveryFee: '0',
        currency: 'USD',
        paymentMethod: PaymentMethod.ONLINE,
        estimatedPreparationTime: 0,
      });

      expect(result).toBeDefined();
      expect(result.id).toBe('order-1');
    });

    it('should throw BadRequestException for empty items', async () => {
      await expect(
        orderService.createOrder({
          userId: 'user-1',
          cafeId: 'cafe-1',
          items: [],
          discount: '0',
          deliveryFee: '0',
          currency: 'USD',
          paymentMethod: PaymentMethod.ONLINE,
          estimatedPreparationTime: 0,
        }),
      ).rejects.toThrow('Order must have at least one item');
    });

    it('should throw BadRequestException for products not in cafe', async () => {
      mockPrisma.product.findMany.mockResolvedValue([]);

      await expect(
        orderService.createOrder({
          userId: 'user-1',
          cafeId: 'cafe-1',
          items: [{ productId: 'prod-1', quantity: 1 }],
          discount: '0',
          deliveryFee: '0',
          currency: 'USD',
          paymentMethod: PaymentMethod.ONLINE,
          estimatedPreparationTime: 0,
        }),
      ).rejects.toThrow('One or more products not found or unavailable');
    });

    it('should throw BadRequestException for negative total', async () => {
      const products = [
        { id: 'prod-1', cafeId: 'cafe-1', name: 'Espresso', basePrice: new Decimal('3.50'), imageUrl: null, isAvailable: true, deletedAt: null },
      ];
      mockPrisma.product.findMany.mockResolvedValue(products);

      await expect(
        orderService.createOrder({
          userId: 'user-1',
          cafeId: 'cafe-1',
          items: [{ productId: 'prod-1', quantity: 1 }],
          discount: '100',
          deliveryFee: '0',
          currency: 'USD',
          paymentMethod: PaymentMethod.ONLINE,
          estimatedPreparationTime: 0,
        }),
      ).rejects.toThrow('total must not be negative');
    });

    it('should throw BadRequestException for invalid decimal places', async () => {
      const products = [
        { id: 'prod-1', cafeId: 'cafe-1', name: 'Espresso', basePrice: new Decimal('3.555'), imageUrl: null, isAvailable: true, deletedAt: null },
      ];
      mockPrisma.product.findMany.mockResolvedValue(products);

      await expect(
        orderService.createOrder({
          userId: 'user-1',
          cafeId: 'cafe-1',
          items: [{ productId: 'prod-1', quantity: 1 }],
          discount: '0',
          deliveryFee: '0',
          currency: 'USD',
          paymentMethod: PaymentMethod.ONLINE,
          estimatedPreparationTime: 0,
        }),
      ).rejects.toThrow('subtotal must have at most 2 decimal places');
    });
  });

  describe('updateOrderStatus', () => {
    it('should update status for valid transition', async () => {
      const order = { id: 'order-1', cafeId: 'cafe-1', status: OrderStatus.PENDING };
      mockPrisma.order.findFirst.mockResolvedValue(order);
      mockPrisma.order.update.mockResolvedValue(order);

      const user = { id: 'user-1', email: 'test@test.com', name: 'Test', roles: ['CAFE_OWNER'] as ('CAFE_OWNER' | 'CAFE_MANAGER' | 'BARISTA' | 'CAFE_STAFF')[] };

      await expect(
        orderService.updateOrderStatus('order-1', 'cafe-1', OrderStatus.CONFIRMED, user),
      ).resolves.not.toThrow();
    });

    it('should throw NotFoundException for non-existent order', async () => {
      mockPrisma.order.findFirst.mockResolvedValue(null);

      const user = { id: 'user-1', email: 'test@test.com', name: 'Test', roles: ['CAFE_OWNER'] as ('CAFE_OWNER' | 'CAFE_MANAGER' | 'BARISTA' | 'CAFE_STAFF')[] };

      await expect(
        orderService.updateOrderStatus('non-existent', 'cafe-1', OrderStatus.CONFIRMED, user),
      ).rejects.toThrow('Order not found');
    });

    it('should throw BadRequestException for invalid transition', async () => {
      const order = { id: 'order-1', cafeId: 'cafe-1', status: OrderStatus.COMPLETED };
      mockPrisma.order.findFirst.mockResolvedValue(order);

      const user = { id: 'user-1', email: 'test@test.com', name: 'Test', roles: ['CAFE_OWNER'] as ('CAFE_OWNER' | 'CAFE_MANAGER' | 'BARISTA' | 'CAFE_STAFF')[] };

      await expect(
        orderService.updateOrderStatus('order-1', 'cafe-1', OrderStatus.PENDING, user),
      ).rejects.toThrow('Invalid status transition');
    });
  });
});
