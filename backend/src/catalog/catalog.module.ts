import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module';

import { CatalogController, PublicMenuController } from './catalog.controller';
import { CatalogRepository } from './catalog.repository';
import { CatalogService } from './catalog.service';
@Module({
  imports: [PrismaModule],
  controllers: [CatalogController, PublicMenuController],
  providers: [CatalogService, CatalogRepository],
})
export class CatalogModule {}
