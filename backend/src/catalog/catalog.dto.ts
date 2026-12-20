import {
  channels,
  type Channel,
  type Checkout,
  type CartLine,
  type ProductInput,
  type CategoryInput,
  type GroupInput,
  type TableInput,
} from '@cafe/contracts';
import { PaymentMethod } from '@cafe/contracts/orders';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
const optional = () => ValidateIf((_, v) => v !== undefined);
const amount = () => Matches(/^\d{1,8}(\.\d{1,2})?$/);
const currency = () => Matches(/^[A-Z]{3}$/);
const image = /^https:\/\/[^\s@]+$/i;
class Named {
  @Length(1, 100) @Matches(/^\S.*\S$|^\S$/u) name!: string;
  @IsInt() @Min(0) @Max(99999) sortOrder!: number;
}
class Display extends Named {
  @MaxLength(1000) description!: string;
  @MaxLength(1000) @Matches(/^$|^https:\/\/[^\s@]+$/i) imageUrl!: string;
}
export class CategoryDto extends Display implements CategoryInput {
  @MaxLength(100) english!: string;
  @IsBoolean() visible!: boolean;
  @IsBoolean() archived!: boolean;
  @IsBoolean() compact!: boolean;
}
class Choice extends Named {
  @amount() price!: string;
  @IsBoolean() isAvailable!: boolean;
}
class VariantDto extends Choice {
  @MaxLength(50) sku!: string;
}
export class GroupDto extends Named implements GroupInput {
  @currency() currency!: string;
  @IsBoolean() isAvailable!: boolean;
  @IsInt() @Min(0) @Max(50) min!: number;
  @IsInt() @Min(1) @Max(50) max!: number;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => Choice)
  options!: Choice[];
}
export class ProductDto extends Display implements ProductInput {
  @Length(1, 100) categoryId!: string;
  @MaxLength(50) sku!: string;
  @IsArray()
  @ArrayMaxSize(10)
  @Matches(image, { each: true })
  @MaxLength(1000, { each: true })
  gallery!: string[];
  @IsArray() @ArrayMaxSize(20) @Length(1, 50, { each: true }) tags!: string[];
  @IsBoolean() featured!: boolean;
  @IsBoolean() isActive!: boolean;
  @IsBoolean() isAvailable!: boolean;
  @IsInt() @Min(0) @Max(1440) preparationTime!: number;
  @amount() basePrice!: string;
  @currency() currency!: string;
  @IsArray()
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => VariantDto)
  variants!: VariantDto[];
  @IsArray() @ArrayMaxSize(20) @ArrayUnique() @Length(1, 100, { each: true }) groupIds!: string[];
}
export class TableDto extends Named implements TableInput {
  @MaxLength(1000) description!: string;
  @MaxLength(80) section!: string;
  @IsInt() @Min(1) @Max(1000) capacity!: number;
  @IsBoolean() isActive!: boolean;
}
export class AvailabilityDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @Length(1, 100, { each: true })
  ids!: string[];
  @IsBoolean() isAvailable!: boolean;
}
export class ArchiveDto {
  @IsBoolean() archived!: boolean;
}
export class QrDto {
  @IsBoolean() issue!: boolean;
}
export class SearchDto {
  @optional() @MaxLength(100) search?: string;
  @optional() @IsString() categoryId?: string;
  @optional()
  @IsIn(['all', 'archived', 'available', 'unavailable', 'active', 'inactive', 'visible', 'hidden', 'sale'])
  filter?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(100000) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(60) limit = 18;
}
class LineDto implements CartLine {
  @Length(1, 100) productId!: string;
  @optional() @Length(1, 100) variantId?: string;
  @IsArray() @ArrayUnique() @ArrayMaxSize(100) @Length(1, 100, { each: true }) optionIds!: string[];
  @IsInt() @Min(1) @Max(999) quantity!: number;
  @MaxLength(500) note!: string;
  @amount() expectedPrice!: string;
}
export class CheckoutDto implements Checkout {
  @IsUUID() requestId!: string;
  @IsIn(Object.keys(channels)) channel!: Channel;
  @optional() @Length(1, 100) tableId?: string;
  @optional() @Length(1, 100) branchId?: string;
  @optional() @IsString() @Length(1, 100) customerId?: string;
  @MaxLength(1000) customerNote!: string;
  @IsEnum(PaymentMethod) paymentMethod!: PaymentMethod;
  @currency() currency!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => LineDto)
  items!: LineDto[];
}
