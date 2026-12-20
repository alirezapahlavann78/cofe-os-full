import { Module } from '@nestjs/common';

import { FinanceRepository } from '../finance/finance.repository';

import { AnalyticsService } from './analytics.service';
import { CrmController } from './crm.controller';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { LoyaltyController } from './loyalty.controller';
import { LoyaltyService } from './loyalty.service';
import { RewardsService } from './rewards.service';
import { SegmentsService } from './segments.service';
import { TiersService } from './tiers.service';

/**
 * CRM & loyalty module: customers, segmentation, points ledger, tiers, rewards and
 * analytics. Imports nothing from FinanceModule — it only reuses the finance
 * repository and policy as plain functions (no DI cycle), while FinanceModule
 * imports CrmModule to hand payment/refund hooks to LoyaltyService.
 */
@Module({
  controllers: [CustomersController, LoyaltyController, CrmController],
  providers: [
    FinanceRepository,
    CustomersService,
    SegmentsService,
    LoyaltyService,
    RewardsService,
    TiersService,
    AnalyticsService,
  ],
  exports: [LoyaltyService, CustomersService],
})
export class CrmModule {}
