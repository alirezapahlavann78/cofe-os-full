import type { AuthUser, CafeRole } from '@cafe/contracts/auth';
import { OrderStatus } from '@cafe/contracts/orders';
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

import { CurrentCafe, CurrentCafeMembership } from '../common/decorators/current-cafe.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';

import { OrderResponseDto, OrderListResponseDto } from './dto/order-response.dto';
import { CreateOrderDto, UpdateOrderStatusDto } from './dto/order.dto';
import { OrderService } from './services/order.service';


@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly orderService: OrderService) {}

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
      estimatedPreparationTime: dto.estimatedPreparationTime,
    });

    return this.mapToResponse(order);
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
    @Query('page') page = 1,
    @Query('limit') limit = 20,
    @Query('status') status?: OrderStatus,
  ): Promise<OrderListResponseDto> {
    if(!Number.isSafeInteger(Number(page))||Number(page)<1||!Number.isSafeInteger(Number(limit))||Number(limit)<1||(status!==undefined&&!Object.values(OrderStatus).includes(status)))throw new BadRequestException();
    const result = await this.orderService.getOrdersByCafe(cafeId, {
      page: Number(page),
      limit: Math.min(Number(limit), 100),
      status,
    });

    return {
      data: result.data.map((order: any) => this.mapToListItem(order)),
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
    return this.mapToResponse(order);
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
    const order = await this.orderService.updateOrderStatus(id, cafeId, dto.status, user, dto.rejectionReason, membership?.role);
    return this.mapToResponse(order);
  }

  private mapToResponse(order: any): OrderResponseDto {
    return {
      id: order.id,
      userId: order.userId,
      cafeId: order.cafeId,
      cafeName: order.cafe?.name ?? '',
      items: order.items.map((item: any) => ({
        id: item.id,
        productId: item.productId,
        productNameSnapshot: item.productNameSnapshot,
        productImageSnapshot: item.productImageSnapshot,
        unitPriceSnapshot: item.unitPriceSnapshot.toString(),
        quantity: item.quantity,
        modifiersSnapshot: item.modifiersSnapshot,
        subtotal: item.subtotal.toString(),
      })),
      subtotal: order.subtotal.toString(),
      discount: order.discount.toString(),
      deliveryFee: order.deliveryFee.toString(),
      total: order.total.toString(),
      currency: order.currency,
      paymentMethod: order.paymentMethod,
      status: order.status,
      customerNote: order.customerNote,
      estimatedPreparationTime: order.estimatedPreparationTime,
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
    };
  }

  private mapToListItem(order: any): any {
    const response = this.mapToResponse(order);
    return {
      ...response,
      customer: {
        id: order.user?.id ?? '',
        name: order.user?.name ?? '',
        email: order.user?.email ?? null,
      },
    };
  }
}