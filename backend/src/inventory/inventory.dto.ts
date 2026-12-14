import { inventoryUnits, type InventoryUnit } from '@cafe/contracts';
import { WasteReason } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';

const optional = () => ValidateIf((_, v) => v !== undefined);
const qty = () => Matches(/^\d{1,12}(\.\d{1,4})?$/);
const amount = () => Matches(/^\d{1,9}(\.\d{1,4})?$/);
const units = Object.keys(inventoryUnits);
class Named { @Length(1, 100) @Matches(/^\S.*\S$|^\S$/u) name!: string; @IsInt() @Min(0) @Max(99999) sortOrder!: number; }
export class BranchDto {
  @Length(1, 100) @Matches(/^\S.*\S$|^\S$/u) name!: string;
  @Length(1, 20) @Matches(/^[A-Za-z0-9_-]+$/) code!: string;
  @MaxLength(300) address = '';
  @MaxLength(30) phone = '';
  @MaxLength(100) contactName = '';
  @MaxLength(200) openingHours = '';
  @Matches(/^[A-Z]{3}$/) currency = 'IRT';
  @IsBoolean() isActive = true;
}
export class BranchAccessDto {
  @IsUUID() membershipId!: string;
  @IsArray() @ArrayUnique() @ArrayMaxSize(100) @Length(1, 100, { each: true }) branchIds!: string[];
}
export class IngredientCategoryDto extends Named {
  @MaxLength(100) english = '';
  @MaxLength(500) description = '';
  @IsBoolean() isActive = true;
  @IsBoolean() archived = false;
}
export class SupplierDto {
  @Length(1, 100) @Matches(/^\S.*\S$|^\S$/u) name!: string;
  @Length(1, 30) @Matches(/^[A-Za-z0-9_-]+$/) code!: string;
  @MaxLength(100) contactName = '';
  @MaxLength(30) phone = '';
  @MaxLength(150) @Matches(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/) email = '';
  @MaxLength(300) address = '';
  @MaxLength(1000) notes = '';
  @IsBoolean() isActive = true;
  @IsOptional() @IsArray() @ArrayMaxSize(200) @Length(1, 100, { each: true }) ingredientIds?: string[];
}
export class IngredientDto {
  @Length(1, 100) @Matches(/^\S.*\S$|^\S$/u) name!: string;
  @MaxLength(100) english = '';
  @Length(1, 50) @Matches(/^[A-Za-z0-9_.-]+$/) code!: string;
  @MaxLength(1000) description = '';
  @IsIn(units) baseUnit!: InventoryUnit;
  @MaxLength(1000) @Matches(/^$|^https:\/\/[^\s@]+$/i) imageUrl = '';
  @Length(1, 100) categoryId!: string;
  @IsBoolean() isActive = true;
  @qty() minStock = '0';
  @qty() preferredStock = '0';
  @optional() @IsString() @Length(1, 100) defaultSupplierId?: string | null;
  @MaxLength(1000) notes = '';
}
export class ArchiveDto { @IsBoolean() archived!: boolean; }
export class SupplierIngredientsDto {
  @IsArray() @ArrayMaxSize(200) @ArrayUnique() @Length(1, 100, { each: true }) ingredientIds!: string[];
}
export class PageQuery {
  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page = 1;
  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
  @optional() @IsString() @MaxLength(100) search?: string;
  @optional() @IsString() @MaxLength(100) branchId?: string;
  @optional() @IsString() @MaxLength(100) categoryId?: string;
  @optional() @IsIn(['all', 'active', 'inactive', 'archived', 'low', 'out', 'ok']) filter?: string;
  @optional() @IsString() @MaxLength(100) ingredientId?: string;
  @optional() @IsString() @MaxLength(100) productId?: string;
  @optional() @IsEnum(WasteReason) reason?: WasteReason;
  @optional() @IsIn(['all', 'open', 'resolved', 'acknowledged']) state?: string;
  @optional() @IsIn(['low', 'out', 'expiring', 'expired', 'ok', 'all']) stock?: string;
  @optional() @IsIn(['recent', 'name', 'quantity'] as const) sort?: string;
  @optional() @Matches(/^\d{4}-\d\d-\d\d$/) @IsDateString({ strict: true }) dateFrom?: string;
  @optional() @Matches(/^\d{4}-\d\d-\d\d$/) @IsDateString({ strict: true }) dateTo?: string;
}
export class ReorderDto { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @Length(1, 100, { each: true }) ids!: string[]; }
export class SettingsDto {
  @IsIn(['BLOCK', 'ALLOW', 'MANAGER_OVERRIDE']) negativeStockPolicy!: 'BLOCK' | 'ALLOW' | 'MANAGER_OVERRIDE';
  @IsInt() @Min(0) @Max(365) expiryAlertDays!: number;
}
class Requested { @IsUUID() requestId!: string; }
export class AdjustmentDto extends Requested {
  @Length(1, 100) branchId!: string;
  @Length(1, 100) ingredientId!: string;
  @IsIn(['MANUAL_INCREASE', 'MANUAL_DECREASE', 'OPENING_BALANCE', 'STOCK_COUNT_ADJUSTMENT']) type!: 'MANUAL_INCREASE' | 'MANUAL_DECREASE' | 'OPENING_BALANCE' | 'STOCK_COUNT_ADJUSTMENT';
  @qty() quantity!: string;
  @IsIn(units) unit!: InventoryUnit;
  @optional() @amount() unitCost?: string;
  @IsBoolean() allowNegative = false;
  @MaxLength(500) note = '';
}
export class ReversalDto extends Requested { @MaxLength(500) note = ''; }
class BatchDto {
  @IsOptional() @Matches(/^\d{4}-\d\d-\d\d$/) @IsDateString({ strict: true }) expiresAt?: string;
  @MaxLength(100) @Matches(/^$|^[A-Za-z0-9_.-]+$/) batchCode = '';
}
export class WasteDto extends Requested {
  @Length(1, 100) branchId!: string;
  @Length(1, 100) ingredientId!: string;
  @qty() quantity!: string;
  @IsIn(units) unit!: InventoryUnit;
  @IsEnum(WasteReason) reason!: WasteReason;
  @MaxLength(500) description = '';
  @MaxLength(1000) @Matches(/^$|^https:\/\/[^\s@]+$/i) evidenceUrl = '';
  @optional() @IsString() @Length(1, 100) batchId?: string;
}
class Line extends BatchDto {
  @Length(1, 100) ingredientId!: string;
  @qty() quantity!: string;
  @IsIn(units) unit!: InventoryUnit;
  @MaxLength(300) note = '';
}
export class RecipeDto {
  @Length(1, 100) productId!: string;
  @optional() @IsString() @Length(1, 100) variantId?: string | null;
  @MaxLength(500) notes = '';
  @IsBoolean() active = true;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => Line) lines!: Line[];
}
export class WasteQuery extends PageQuery {}
export class PurchaseOrderDto {
  @Length(1, 100) branchId!: string;
  @Length(1, 100) supplierId!: string;
  @Matches(/^[A-Z]{3}$/) currency!: string;
  @optional() @Matches(/^\d{4}-\d\d-\d\d$/) @IsDateString({ strict: true }) expectedDate?: string;
  @MaxLength(1000) notes = '';
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => POLine) lines!: POLine[];
}
export class POLine extends BatchDto {
  @Length(1, 100) ingredientId!: string;
  @qty() quantity!: string;
  @IsIn(units) unit!: InventoryUnit;
  @amount() expectedUnitCost!: string;
  @MaxLength(300) note = '';
}
export class POUpdateDto extends PurchaseOrderDto { @IsUUID() requestId!: string; }
export class ActionDto extends Requested { @MaxLength(500) reason = ''; }
export class ReceiveDto extends Requested {
  @MaxLength(500) note = '';
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => ReceiveLine) lines!: ReceiveLine[];
}
export class ReceiveLine extends BatchDto {
  @Length(1, 100) lineId!: string;
  @qty() quantity!: string;
  @IsIn(units) unit!: InventoryUnit;
  @amount() unitCost!: string;
  @MaxLength(300) note = '';
}
export class TransferDto {
  @Length(1, 100) fromBranchId!: string;
  @Length(1, 100) toBranchId!: string;
  @MaxLength(1000) notes = '';
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => Line) lines!: Line[];
}
export class TransferCreateDto extends TransferDto { @IsUUID() requestId!: string; }
export class TransferReceiveLine {
  @Length(1, 100) lineId!: string;
  @qty() quantity!: string;
  @MaxLength(300) note = '';
}
export class TransferReceiveDto extends Requested {
  @MaxLength(500) note = '';
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => TransferReceiveLine) lines!: TransferReceiveLine[];
}
