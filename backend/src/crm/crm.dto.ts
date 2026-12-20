import { CUSTOMER_STATUSES } from '@cafe/contracts';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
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
} from 'class-validator';

const optional = () => ValidateIf((_, v) => v !== undefined && v !== null);
const amount = () => Matches(/^\d{1,9}(\.\d{1,4})?$/);
const day = () => Matches(/^\d{4}-\d{2}-\d{2}$/);

/** Every CRM write carries a client UUID for idempotency (except settings PUT). */
export class Requested {
  @IsUUID()
  requestId!: string;
}

export class CrmPageQuery {
  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page?: number;
  @optional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @optional() @IsString() @MaxLength(100) search?: string;
  @optional() @IsIn(['all', ...CUSTOMER_STATUSES]) status?: string;
  @optional() @IsString() @MaxLength(50) tag?: string;
  @optional() @IsString() @Length(1, 64) segmentId?: string;
  @optional() @IsIn(['recent', 'name', 'totalOrders', 'totalSpend']) sort?: string;
  @optional() @day() @IsDateString({ strict: true }) dateFrom?: string;
  @optional() @day() @IsDateString({ strict: true }) dateTo?: string;
}

export class CustomerDto extends Requested {
  @IsString()
  @Length(1, 120)
  name!: string;

  @optional()
  @IsString()
  @Length(1, 30)
  phone?: string;

  @optional()
  @ValidateIf((_, v) => v !== '')
  @IsEmail()
  @MaxLength(200)
  email?: string;

  @optional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @optional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(20)
  @Length(1, 30, { each: true })
  tags?: string[];
}

export class CustomerStatusDto extends Requested {
  @IsIn(['ACTIVE', 'INACTIVE'])
  status!: 'ACTIVE' | 'INACTIVE';
}

export class SegmentDto extends Requested {
  @IsString()
  @Length(1, 100)
  name!: string;

  @optional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsObject()
  conditions!: unknown;

  @optional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;

  @optional()
  @IsBoolean()
  isActive?: boolean;
}

/** No requestId — mirrors the finance settings contract (forbidNonWhitelisted). */
export class LoyaltySettingsDto {
  @amount()
  earnRate!: string;

  @amount()
  pointValue!: string;

  @amount()
  minPurchase!: string;

  @IsInt()
  @Min(0)
  @Max(1000000)
  maxEarnPerOrder!: number;

  @IsInt()
  @Min(0)
  @Max(3650)
  pendingDays!: number;

  @IsInt()
  @Min(0)
  @Max(3650)
  expiryDays!: number;
}

export class AdjustPointsDto extends Requested {
  @IsString()
  @Length(1, 64)
  customerId!: string;

  @IsInt()
  @Min(-1000000)
  @Max(1000000)
  points!: number;

  @IsString()
  @Length(1, 500)
  reason!: string;
}

export class ExpirePointsDto extends Requested {}

export class RewardDto extends Requested {
  @IsString()
  @Length(1, 120)
  name!: string;

  @optional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsInt()
  @Min(1)
  @Max(100000000)
  requiredPoints!: number;

  @optional()
  @IsInt()
  @Min(0)
  @Max(10000000)
  stock?: number | null;

  @optional()
  @IsBoolean()
  isActive?: boolean;

  @optional()
  @IsDateString()
  expiresAt?: string | null;
}

export class RewardStatusDto extends Requested {
  @IsBoolean()
  isActive!: boolean;
}

export class RedemptionCreateDto extends Requested {
  @IsString()
  @Length(1, 64)
  customerId!: string;

  @IsString()
  @Length(1, 64)
  rewardId!: string;
}

export class RedemptionCancelDto extends Requested {}

export class TierDto extends Requested {
  @IsString()
  @Length(1, 80)
  name!: string;

  @optional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;

  @amount()
  minSpend!: string;

  @IsInt()
  @Min(0)
  @Max(1000000)
  minOrders!: number;

  @IsArray()
  @ArrayMaxSize(30)
  @Length(1, 120, { each: true })
  benefits!: string[];

  @IsInt()
  @Min(0)
  @Max(3650)
  validityDays!: number;

  @optional()
  @IsBoolean()
  isActive?: boolean;
}

export class TierReorderDto extends Requested {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @Length(1, 64, { each: true })
  ids!: string[];
}

/** Manager assignment of a tier; clearing sends tierId null/omitted. */
export class ManualTierDto extends Requested {
  @optional()
  @IsString()
  @Length(1, 64)
  tierId?: string | null;
}

export class AnalyticsQuery {
  @optional() @day() @IsDateString({ strict: true }) dateFrom?: string;
  @optional() @day() @IsDateString({ strict: true }) dateTo?: string;
}
