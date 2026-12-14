import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { EventsModule } from '../events/events.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PrismaModule } from '../prisma/prisma.module';

import { DashboardController } from './dashboard.controller';
import { OrdersController } from './orders.controller';
import { OrderRepository } from './repositories/order.repository';
import { DashboardService } from './services/dashboard.service';
import { OrderService } from './services/order.service';

@Module({
  imports: [PrismaModule, EventsModule, AuthModule, InventoryModule],
  controllers: [OrdersController, DashboardController],
  providers: [DashboardService, OrderService, OrderRepository],
  exports: [OrderService, OrderRepository],
})
export class OrdersModule {}
