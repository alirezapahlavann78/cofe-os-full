import { Injectable } from '@nestjs/common';
import { Prisma, Order, OrderStatus, OrderItem, User, Cafe } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { PrismaService } from '../../prisma/prisma.service';

export interface OrderWithRelations extends Order {
  user: Pick<User, 'id' | 'name' | 'email'> | null;
  cafe: Pick<Cafe, 'id' | 'name'> | null;
  items: (OrderItem & { product: { name: string; imageUrl: string | null } })[];
}

export type OrderWithItems = OrderWithRelations;

export interface PaginatedOrders {
  data: OrderWithRelations[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

@Injectable()
export class OrderRepository {
  constructor(public readonly prisma: PrismaService) {}

  private readonly orderInclude = {
    user: { select: { id: true, name: true, email: true } },
    cafe: { select: { id: true, name: true } },
    items: {
      include: {
        product: { select: { name: true, imageUrl: true } },
      },
    },
  };

  async create(
    userId: string,
    cafeId: string,
    data: {
      status: OrderStatus;
      subtotal: Decimal;
      discount: Decimal;
      deliveryFee: Decimal;
      total: Decimal;
      currency: string;
      paymentMethod: string;
      customerNote: string | null;
      estimatedPreparationTime: number;
      items: Array<{
        productId: string;
        productNameSnapshot: string;
        productImageSnapshot: string | null;
        unitPriceSnapshot: Decimal;
        quantity: number;
        modifiersSnapshot: Prisma.InputJsonValue;
        subtotal: Decimal;
      }>;
    },
  ): Promise<OrderWithRelations> {
    return this.prisma.order.create({
      data: {
        userId,
        cafeId,
        status: data.status,
        subtotal: data.subtotal,
        discount: data.discount,
        deliveryFee: data.deliveryFee,
        total: data.total,
        currency: data.currency,
        paymentMethod: data.paymentMethod as any,
        customerNote: data.customerNote,
        estimatedPreparationTime: data.estimatedPreparationTime,
        items: { create: data.items },
      },
      include: this.orderInclude,
    });
  }

  async findById(id: string): Promise<OrderWithRelations | null> {
    return this.prisma.order.findUnique({
      where: { id },
      include: this.orderInclude,
    });
  }

  async findByIdAndCafe(id: string, cafeId: string): Promise<OrderWithRelations | null> {
    return this.prisma.order.findFirst({
      where: { id, cafeId },
      include: this.orderInclude,
    });
  }

  async findByCafe(
    cafeId: string,
    options: {
      page: number;
      limit: number;
      status?: OrderStatus;
      userId?: string;
    },
  ): Promise<PaginatedOrders> {
    const { page, limit, status, userId } = options;
    const skip = (page - 1) * limit;

    const where: Prisma.OrderWhereInput = {
      cafeId,
      deletedAt: null,
      ...(status && { status }),
      ...(userId && { userId }),
    };

    const [data, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: this.orderInclude,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async updateStatus(
    id: string,
    cafeId: string,
    status: OrderStatus,
    rejectionReason?: string,
  ): Promise<OrderWithRelations> {
    return this.prisma.order.update({
      where: { id, cafeId },
      data: { status, ...(rejectionReason && { rejectionReason }) },
      include: this.orderInclude,
    });
  }

  async getUserCafeMembership(userId: string, cafeId: string) {
    return this.prisma.cafeMembership.findUnique({
      where: { userId_cafeId: { userId, cafeId } },
    });
  }

  async getProductByIdAndCafe(productId: string, cafeId: string) {
    return this.prisma.product.findFirst({
      where: { id: productId, cafeId, deletedAt: null, isAvailable: true },
    });
  }
}