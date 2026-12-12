import { Expose, Type } from 'class-transformer';

class OrderModifierSnapshotDto {
  @Expose()
  id!: string;

  @Expose()
  name!: string;

  @Expose()
  price!: string;

  @Expose()
  @Type(() => Number)
  quantity?: number;
}

class OrderItemDto {
  @Expose()
  id!: string;

  @Expose()
  productId!: string;

  @Expose()
  productNameSnapshot!: string;

  @Expose()
  productImageSnapshot?: string | null;

  @Expose()
  unitPriceSnapshot!: string;

  @Expose()
  @Type(() => Number)
  quantity!: number;

  @Expose()
  @Type(() => OrderModifierSnapshotDto)
  modifiersSnapshot!: OrderModifierSnapshotDto[];

  @Expose()
  subtotal!: string;
}

class OrderCustomerDto {
  @Expose()
  id!: string;

  @Expose()
  name!: string;

  @Expose()
  email?: string | null;
}

export class OrderResponseDto {
  @Expose()
  id!: string;

  @Expose()
  userId!: string;

  @Expose()
  cafeId!: string;

  @Expose()
  cafeName!: string;

  @Expose()
  @Type(() => OrderItemDto)
  items!: OrderItemDto[];

  @Expose()
  subtotal!: string;

  @Expose()
  discount!: string;

  @Expose()
  deliveryFee!: string;

  @Expose()
  total!: string;

  @Expose()
  currency!: string;

  @Expose()
  paymentMethod!: string;

  @Expose()
  status!: string;

  @Expose()
  customerNote?: string | null;

  @Expose()
  @Type(() => Number)
  estimatedPreparationTime!: number;

  @Expose()
  createdAt!: string;

  @Expose()
  updatedAt!: string;
}

export class OrderListItemResponseDto extends OrderResponseDto {
  @Expose()
  @Type(() => OrderCustomerDto)
  customer!: OrderCustomerDto;
}

export class OrderListResponseDto {
  @Expose()
  @Type(() => OrderListItemResponseDto)
  data!: OrderListItemResponseDto[];

  @Expose()
  meta!: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}