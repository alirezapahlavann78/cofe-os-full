import type { AuthUser, CafeRole } from '@cafe/contracts/auth';
import {
  OrderStatus,
  type Money,
  type OrderItem,
  type OrderListResponseDto,
  type OrderResponseDto,
} from '@cafe/contracts/orders';
import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';

import { CheckoutDto } from '../catalog/catalog.dto';
import { CurrentCafe, CurrentCafeMembership } from '../common/decorators/current-cafe.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';

import { OrderQueryDto, CreateOrderDto, UpdateOrderStatusDto } from './dto/order.dto';
import { allowedStatuses } from './policies/order-transition.policy';
import type { OrderWithItems } from './repositories/order.repository';
import { OrderService } from './services/order.service';

@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly orderService: OrderService) {}

  @Post('pos')
  @Roles('CAFE_OWNER', 'CAFE_MANAGER', 'CAFE_STAFF', 'BARISTA')
  async checkout(@Body() input: CheckoutDto, @CurrentCafe() cafeId: string, @CurrentUser() user: AuthUser) {
    return this.mapToListItem(await this.orderService.checkout(cafeId, user.id, input), user.roles[0]);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new order' })
  @Roles('CAFE_OWNER', 'CAFE_MANAGER', 'CAFE_STAFF', 'BARISTA')
  async createOrder(
    @Body() dto: CreateOrderDto,
    @CurrentUser() user: AuthUser,
    @CurrentCafe() cafeId: string,
  ): Promise<OrderResponseDto> {
    const order = await this.orderService.createOrder({
      userId: user.id,
      cafeId,
      items: dto.items,
      discount: dto.discount,
      deliveryFee: dto.deliveryFee,
      currency: dto.currency,
      paymentMethod: dto.paymentMethod,
      customerNote: dto.customerNote,
      customerId: dto.customerId,
      estimatedPreparationTime: dto.estimatedPreparationTime,
    });

    return this.mapToListItem(order, user.roles[0]);
  }

  @Get()
  @ApiOperation({ summary: 'List orders for the current cafe' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiQuery({ name: 'status', required: false, enum: OrderStatus })
  @Roles('CAFE_OWNER', 'CAFE_MANAGER', 'CAFE_STAFF', 'BARISTA')
  async listOrders(
    @CurrentUser() user: AuthUser,
    @CurrentCafe() cafeId: string,
    @Query() query: OrderQueryDto,
  ): Promise<OrderListResponseDto> {
    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) throw new BadRequestException();
    const result = await this.orderService.getOrdersByCafe(cafeId, query);
    return {
      data: result.data.map((order) => this.mapToListItem(order, user.roles[0])),
      meta: result.meta,
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get order by ID' })
  @Roles('CAFE_OWNER', 'CAFE_MANAGER', 'CAFE_STAFF', 'BARISTA')
  async getOrder(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @CurrentCafe() cafeId: string,
  ): Promise<OrderResponseDto> {
    const order = await this.orderService.getOrderById(id, cafeId);
    return this.mapToListItem(order, user.roles[0]);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update order status' })
  @Roles('CAFE_OWNER', 'CAFE_MANAGER', 'BARISTA')
  async updateOrderStatus(
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user: AuthUser,
    @CurrentCafe() cafeId: string,
    @CurrentCafeMembership() membership?: { role: CafeRole },
  ): Promise<OrderResponseDto> {
    const order = await this.orderService.updateOrderStatus(
      id,
      cafeId,
      dto.status,
      user,
      dto.rejectionReason,
      membership?.role,
      dto.expectedStatus,
    );
    return this.mapToListItem(order, user.roles[0]);
  }

  private mapToListItem(order: OrderWithItems, role: CafeRole): OrderResponseDto {
    return {
      id: order.id,
      channel: order.channel,
      tableName: order.tableName,
      userId: order.userId,
      cafeId: order.cafeId,
      cafeName: order.cafe?.name ?? '',
      items: order.items.map((item) => ({
        id: item.id,
        note: item.note,
        variantSnapshot: item.variantSnapshot as OrderItem['variantSnapshot'],
        productId: item.productId,
        productNameSnapshot: item.productNameSnapshot,
        productImageSnapshot: item.productImageSnapshot,
        unitPriceSnapshot: item.unitPriceSnapshot.toString() as Money,
        quantity: item.quantity,
        modifiersSnapshot: item.modifiersSnapshot as unknown as OrderItem['modifiersSnapshot'],
        subtotal: item.subtotal.toString() as Money,
      })),
      subtotal: order.subtotal.toString() as Money,
      discount: order.discount.toString() as Money,
      deliveryFee: order.deliveryFee.toString() as Money,
      total: order.total.toString() as Money,
      currency: order.currency,
      paymentMethod: order.paymentMethod,
      status: order.status,
      customerNote: order.customerNote,
      estimatedPreparationTime: order.estimatedPreparationTime,
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
      allowedStatuses: allowedStatuses(order.status, role),
      rejectionReason: order.rejectionReason,
      customer: {
        id: order.user?.id ?? '',
        name: order.user?.name ?? '',
        email: order.user?.email ?? null,
      },
    };
  }
}
