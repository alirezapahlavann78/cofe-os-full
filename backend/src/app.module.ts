import { Module } from '@nestjs/common';

import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';
import { ConfigModule } from './config/config.module';
import { EventsModule } from './events/events.module';
import { HealthController } from './health.controller';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  controllers: [HealthController],
  imports: [
    ConfigModule,
    PrismaModule,
    AuthModule,
    OrdersModule,
    CommonModule,
    EventsModule,
  ],
})
export class AppModule {}