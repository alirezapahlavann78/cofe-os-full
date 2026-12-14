import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module';

import { ConsumptionService } from './consumption.service';
import { InventoryController } from './inventory.controller';
import { InventoryRepository } from './inventory.repository';
import { InventoryService } from './inventory.service';
import { ProcurementService } from './procurement.service';
import { RecipesService } from './recipes.service';
import { StockService } from './stock.service';

@Module({
  imports: [PrismaModule],
  controllers: [InventoryController],
  providers: [InventoryRepository, InventoryService, StockService, RecipesService, ProcurementService, ConsumptionService],
  exports: [InventoryRepository, InventoryService, StockService, ConsumptionService],
})
export class InventoryModule {}
