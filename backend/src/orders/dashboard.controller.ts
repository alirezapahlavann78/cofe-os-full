import { CAFE_ROLES } from '@cafe/contracts/auth';
import { Controller, Get } from '@nestjs/common';

import { CurrentCafe } from '../common/decorators/current-cafe.decorator';
import { Roles } from '../common/decorators/roles.decorator';

import { DashboardService } from './services/dashboard.service';

@Controller('dashboard')
@Roles(...CAFE_ROLES)
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @Get('summary') summary(@CurrentCafe() cafeId: string) {
    return this.dashboard.summary(cafeId);
  }
}
