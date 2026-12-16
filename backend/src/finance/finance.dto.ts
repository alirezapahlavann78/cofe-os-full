import { PAYMENT_METHODS, type PaymentMethod } from '@cafe/contracts';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional,
  IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf,
} from 'class-validator';

const optional = () => ValidateIf((_, v) => v !== undefined);
const qty = () => Matches(/^\d{1,12}(\.\d{1,4})?$/);
const amount = () => Matches(/^\d{1,9}(\.\d{1,4})?$/);
const methods: PaymentMethod[] = [...PAYMENT_METHODS];
const day = () => Matches(/^\d{4}-\d{2}-\d{2}$/);

class Requested {
  @IsUUID() requestId!: string;
}

export class FinancePageQuery {
  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page = 1;
  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
  @optional() @IsString() @MaxLength(100) branchId?: string;
  @optional() @IsString() @MaxLength(100) orderId?: string;
  @optional() @IsString() @MaxLength(100) registerId?: string;
  @optional() @IsString() @MaxLength(100) cashierId?: string;
  @optional() @IsIn(['all', ...Object.keys(PAYMENT_METHODS)]) method?: string;
  @optional() @IsString() @MaxLength(50) status?: string;
  @optional() @IsString() @MaxLength(50) category?: string;
  @optional() @IsString() @MaxLength(50) paymentStatus?: string;
  @optional() @day() @IsDateString({ strict: true }) dateFrom?: string;
  @optional() @day() @IsDateString({ strict: true }) dateTo?: string;
  @optional() @IsString() @MaxLength(100) search?: string;
}

export class PaymentDto extends Requested {
  @Length(1, 100) orderId!: string;
  @IsIn(methods) method!: PaymentMethod;
  @amount() amount!: string;
  @IsOptional() @Length(1, 100) branchId?: string;
  @IsOptional() @Length(1, 100) sessionId?: string;
  @IsOptional() @MaxLength(300) reference?: string;
  @IsOptional() @MaxLength(500) note?: string;
}

export class RefundDto extends Requested {
  @Length(1, 100) paymentId!: string;
  @amount() amount!: string;
  @IsIn(methods) method!: PaymentMethod;
  @Length(1, 500) reason!: string;
  @IsOptional() @MaxLength(300) reference?: string;
  @IsOptional() @Length(1, 100) sessionId?: string;
}

export class RefundApproveDto extends Requested {
  @IsOptional() @MaxLength(500) note?: string;
  @IsOptional() @Length(1, 100) sessionId?: string;
}

export class RefundRejectDto extends Requested {
  @Length(1, 500) reason!: string;
}

export class RegisterDto {
  @Length(1, 100) @Matches(/^\S.*\S$|^\S$/u) name!: string;
  @Length(1, 30) @Matches(/^[A-Za-z0-9_-]+$/) code = '';
  @Length(1, 100) branchId!: string;
  @IsBoolean() isActive = true;
}

export class SessionOpenDto extends Requested {
  @qty() openingBalance!: string;
}

export class SessionCloseDto extends Requested {
  @qty() countedCash!: string;
  @IsOptional() @MaxLength(500) note?: string;
}

export class CashTxDto extends Requested {
  @IsIn(['MANUAL_IN', 'MANUAL_OUT', 'ADJUSTMENT']) kind!: 'MANUAL_IN' | 'MANUAL_OUT' | 'ADJUSTMENT';
  /** Required for ADJUSTMENT (positive amount is written in this direction). */
  @IsOptional() @IsIn(['INFLOW', 'OUTFLOW']) direction?: 'INFLOW' | 'OUTFLOW';
  @amount() amount!: string;
  @IsOptional() @MaxLength(500) note?: string;
}

export class ExpenseDto extends Requested {
  @Length(1, 100) branchId!: string;
  @Length(1, 50) @Matches(/^\S.*\S$|^\S$/u) category!: string;
  @amount() amount!: string;
  @IsDateString() expenseDate!: string;
  @Length(1, 300) description!: string;
  @IsIn(methods) method!: PaymentMethod;
  @IsOptional() @Length(1, 100) sessionId?: string;
  @IsOptional() @MaxLength(1000) notes?: string;
  @IsOptional() @MaxLength(1000) @Matches(/^$|^https:\/\/[^\s@]+$/i) receiptUrl?: string;
}

export class ExpenseApproveDto extends Requested {
  @IsOptional() @Length(1, 100) sessionId?: string;
}

export class ExpenseRejectDto extends Requested {
  @Length(1, 500) reason!: string;
}

export class ArchiveDto {
  @IsBoolean() archived!: boolean;
}

export class ReconciliationDto extends Requested {
  @Length(1, 100) branchId!: string;
  @day() @IsDateString({ strict: true }) date!: string;
  @IsOptional() @MaxLength(500) note?: string;
}

export class ReconciliationResolveDto extends Requested {
  @IsOptional() @MaxLength(500) note?: string;
}

export class ReportQuery {
  @optional() @Length(1, 100) branchId?: string;
  @optional() @day() @IsDateString({ strict: true }) dateFrom?: string;
  @optional() @day() @IsDateString({ strict: true }) dateTo?: string;
}

export class ExportQuery extends ReportQuery {
  @IsIn(['daily', 'weekly', 'monthly', 'custom', 'branches', 'products']) report!: string;
}

export class SettingsDto {
  @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @Length(1, 50, { each: true }) categories!: string[];
}
