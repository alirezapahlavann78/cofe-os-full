import { type OrderQuery, OrderStatus, PaymentMethod, Money } from '@cafe/contracts/orders';
import { Type } from 'class-transformer';
import {
  Max,
  MaxLength,
  IsIn,
  IsDateString,
  IsString,
  Matches,
  IsInt,
  IsOptional,
  IsArray,
  ValidateNested,
  IsEnum,
  Min,
} from 'class-validator';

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

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsInt()
  @Min(0)
  estimatedPreparationTime!: number;
}

export class UpdateOrderStatusDto {
  @IsOptional() @IsEnum(OrderStatus) expectedStatus?: OrderStatus;
  @IsEnum(OrderStatus)
  status!: OrderStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  rejectionReason?: string;
}
export class OrderQueryDto implements OrderQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsString() cafeId?: string;
  @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
  @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
  @IsOptional() @IsIn(['newest', 'oldest']) sort?: 'newest' | 'oldest';
  @IsOptional() @Matches(/^\d{4}-\d\d-\d\d$/) @IsDateString({ strict: true }) dateFrom?: string;
  @IsOptional() @Matches(/^\d{4}-\d\d-\d\d$/) @IsDateString({ strict: true }) dateTo?: string;
}
