import { Module } from '@nestjs/common';

import { AuthModule } from './auth/auth.module';
import {CatalogModule} from './catalog/catalog.module';
import { CommonModule } from './common/common.module';
import { ConfigModule } from './config/config.module';
import { CrmModule } from './crm/crm.module';
import { EventsModule } from './events/events.module';
import { FinanceModule } from './finance/finance.module';
import { HealthController } from './health.controller';
import { InventoryModule } from './inventory/inventory.module';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  controllers: [HealthController],
  imports: [
    ConfigModule,
    PrismaModule,
    AuthModule,
    OrdersModule,
    CatalogModule,
    InventoryModule,
    FinanceModule,
    CrmModule,
    CommonModule,
    EventsModule,
  ],
})
export class AppModule {}