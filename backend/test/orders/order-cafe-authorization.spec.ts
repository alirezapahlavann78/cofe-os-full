import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { OrderService } from '../../src/orders/services/order.service';
import { OrderRepository } from '../../src/orders/repositories/order.repository';
import { OrderEventEmitter } from '../../src/events/order-events';
import { OrderStatus } from '@cafe/contracts/orders';
import { AuthUser, CafeRole } from '@cafe/contracts/auth';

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
  cafeMembership: {
    findMany: vi.fn(),
  },
};

function createMockPrismaService(): PrismaService {
  const ps = new PrismaService();
  // Override with mock
  return Object.assign(ps, mockPrisma) as PrismaService;
}

describe('OrderCafeAuthorization', () => {
  let orderService: OrderService;
  let orderRepository: OrderRepository;

  beforeEach(() => {
    vi.clearAllMocks();
    orderRepository = new OrderRepository(createMockPrismaService() as unknown as PrismaService);
    const eventEmitter = new OrderEventEmitter();
    orderService = new OrderService(orderRepository, eventEmitter);
  });

  describe('Cafe isolation', () => {
    it('should only return orders from the specified cafe', async () => {
      const cafeAOrders = [
        { id: 'order-1', cafeId: 'cafe-a', status: OrderStatus.PENDING },
        { id: 'order-2', cafeId: 'cafe-a', status: OrderStatus.CONFIRMED },
      ];
      const cafeBOrders = [
        { id: 'order-3', cafeId: 'cafe-b', status: OrderStatus.PENDING },
      ];

      mockPrisma.order.findMany.mockResolvedValue(cafeAOrders);
      mockPrisma.order.count.mockResolvedValue(2);

      const result = await orderService.getOrdersByCafe('cafe-a', { page: 1, limit: 20 });

      expect(mockPrisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ cafeId: 'cafe-a' }) }),
      );
      expect(result.data).toHaveLength(2);
      expect(result.data.every((o: { cafeId: string }) => o.cafeId === 'cafe-a')).toBe(true);
    });

    it('should not find an order from a different cafe', async () => {
      mockPrisma.order.findFirst.mockResolvedValue(null);

      await expect(
        orderService.getOrderById('order-from-cafe-b', 'cafe-a'),
      ).rejects.toThrow('Order not found');
      expect(mockPrisma.order.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'order-from-cafe-b', cafeId: 'cafe-a', deletedAt:null } }),
      );
    });

    it('should find an order from the same cafe', async () => {
      const order = { id: 'order-1', cafeId: 'cafe-a', status: OrderStatus.PENDING };
      mockPrisma.order.findFirst.mockResolvedValue(order);

      const result = await orderService.getOrderById('order-1', 'cafe-a');

      expect(result).not.toBeNull();
      expect(result!.id).toBe('order-1');
    });
  });

  describe('Role-based access control', () => {
    it('should allow CAFE_OWNER to update order status', async () => {
      const order = { id: 'order-1', cafeId: 'cafe-a', status: OrderStatus.PENDING };
      mockPrisma.order.findFirst.mockResolvedValue(order);
      mockPrisma.order.update.mockResolvedValue(order);

      const user: AuthUser = { id: 'user-1', email: 'owner@test.com', name: 'Owner', roles: ['CAFE_OWNER'] };

      await expect(
        orderService.updateOrderStatus('order-1', 'cafe-a', OrderStatus.CONFIRMED, user),
      ).resolves.not.toThrow();
    });

    it('should allow CAFE_MANAGER to update order status', async () => {
      const order = { id: 'order-1', cafeId: 'cafe-a', status: OrderStatus.PENDING };
      mockPrisma.order.findFirst.mockResolvedValue(order);
      mockPrisma.order.update.mockResolvedValue(order);

      const user: AuthUser = { id: 'user-1', email: 'manager@test.com', name: 'Manager', roles: ['CAFE_MANAGER'] };

      await expect(
        orderService.updateOrderStatus('order-1', 'cafe-a', OrderStatus.CONFIRMED, user),
      ).resolves.not.toThrow();
    });

    it('should allow BARISTA to do allowed transitions', async () => {
      const order = { id: 'order-1', cafeId: 'cafe-a', status: OrderStatus.CONFIRMED };
      mockPrisma.order.findFirst.mockResolvedValue(order);
      mockPrisma.order.update.mockResolvedValue(order);

      const user: AuthUser = { id: 'user-1', email: 'barista@test.com', name: 'Barista', roles: ['BARISTA'] };

      await expect(
        orderService.updateOrderStatus('order-1', 'cafe-a', OrderStatus.PREPARING, user),
      ).resolves.not.toThrow();
    });

    it('should reject BARISTA from disallowed transitions', async () => {
      const order = { id: 'order-1', cafeId: 'cafe-a', status: OrderStatus.PENDING };
      mockPrisma.order.findFirst.mockResolvedValue(order);

      const user: AuthUser = { id: 'user-1', email: 'barista@test.com', name: 'Barista', roles: ['BARISTA'] };

      await expect(
        orderService.updateOrderStatus('order-1', 'cafe-a', OrderStatus.PREPARING, user),
      ).rejects.toThrow('Barista can only move orders');
    });

    it('should reject CAFE_STAFF from updating orders', async () => {
      const order = { id: 'order-1', cafeId: 'cafe-a', status: OrderStatus.PENDING };
      mockPrisma.order.findFirst.mockResolvedValue(order);

      const user: AuthUser = { id: 'user-1', email: 'staff@test.com', name: 'Staff', roles: ['CAFE_STAFF'] };

      await expect(
        orderService.updateOrderStatus('order-1', 'cafe-a', OrderStatus.CONFIRMED, user),
      ).rejects.toThrow('Staff members have read-only access');
    });
  });
});
