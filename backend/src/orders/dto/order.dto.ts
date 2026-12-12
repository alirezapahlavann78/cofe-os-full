import { OrderStatus, PaymentMethod, Money } from '@cafe/contracts/orders';
import { Type } from 'class-transformer';
import { IsString, Matches, IsInt, IsOptional, IsArray, ValidateNested, IsEnum, Min } from 'class-validator';

export class CreateOrderItemDto {
  @IsString()
  productId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateOrderModifierDto)
  modifiers?: CreateOrderModifierDto[];
}

export class CreateOrderModifierDto {
  @IsString()
  id!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;
}

export class CreateOrderDto {
  @IsString()
  cafeId!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items!: CreateOrderItemDto[];

  @IsString()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/)
  discount!: Money;

  @IsString()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/)
  deliveryFee!: Money;

  @IsString()
  currency!: string;

  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @IsOptional()
  @IsString()
  customerNote?: string;

  @IsInt()
  @Min(0)
  estimatedPreparationTime!: number;
}

export class UpdateOrderStatusDto {
  @IsEnum(OrderStatus)
  status!: OrderStatus;

  @IsOptional()
  @IsString()
  rejectionReason?: string;
}