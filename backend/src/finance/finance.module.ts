import { Module } from '@nestjs/common';

import { CrmModule } from '../crm/crm.module';
import { PrismaModule } from '../prisma/prisma.module';

import { ExpensesService } from './expenses.service';
import { FinanceController, OrderPaymentsController } from './finance.controller';
import { FinanceRepository } from './finance.repository';
import { PaymentsService } from './payments.service';
import { ReconciliationService } from './reconciliation.service';
import { RefundsService } from './refunds.service';
import { RegistersService } from './registers.service';
import { ReportsService } from './reports.service';

@Module({
  imports: [PrismaModule, CrmModule], // CrmModule → LoyaltyService hooks for payments/refunds
  controllers: [FinanceController, OrderPaymentsController],
  providers: [
    FinanceRepository,
    PaymentsService,
    RefundsService,
    RegistersService,
    ExpensesService,
    ReconciliationService,
    ReportsService,
  ],
  exports: [PaymentsService, RefundsService, RegistersService, ExpensesService],
})
export class FinanceModule {}
