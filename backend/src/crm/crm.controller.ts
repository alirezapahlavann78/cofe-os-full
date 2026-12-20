import type { AuthUser, CafeRole } from '@cafe/contracts/auth';
import { Controller, Get, Query } from '@nestjs/common';

import { CurrentCafe, CurrentCafeMembership } from '../common/decorators/current-cafe.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';

import { AnalyticsService } from './analytics.service';
import { AnalyticsQuery } from './crm.dto';
import { CRM_ROLES, type Access } from './crm.policy';

const CrmStaff = () => Roles(...CRM_ROLES);

function accessOf(cafeId: string, user: AuthUser, membership?: { role: CafeRole }): Access {
  return { cafeId, userId: user.id, role: membership?.role ?? user.roles[0] ?? 'CAFE_STAFF' };
}

/** `/api/v1/crm` — analytics aggregate for the CRM dashboard. */
@Controller('crm')
export class CrmController {
  constructor(private readonly analytics: AnalyticsService) {}

  @CrmStaff() @Get('analytics')
  analyticsReport(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Query() q: AnalyticsQuery,
  ) {
    return this.analytics.report(accessOf(c, u, m), q);
  }
}
