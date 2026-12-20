import type { AuthUser, CafeRole } from '@cafe/contracts/auth';
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';

import { CurrentCafe, CurrentCafeMembership } from '../common/decorators/current-cafe.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';

import { CrmPageQuery, CustomerDto, CustomerStatusDto, ManualTierDto, Requested, SegmentDto } from './crm.dto';
import { CRM_ROLES, MANAGERS, type Access } from './crm.policy';
import { CustomersService } from './customers.service';
import { SegmentsService } from './segments.service';

const CrmStaff = () => Roles(...CRM_ROLES);
const CrmManagers = () => Roles(...MANAGERS);

function accessOf(cafeId: string, user: AuthUser, membership?: { role: CafeRole }): Access {
  return { cafeId, userId: user.id, role: membership?.role ?? user.roles[0] ?? 'CAFE_STAFF' };
}

/**
 * `/api/v1/customers` — directory, profile, order history and segmentation.
 * Literal segment routes are declared before the `:id` routes on purpose.
 */
@Controller('customers')
export class CustomersController {
  constructor(
    private readonly customers: CustomersService,
    private readonly segments: SegmentsService,
  ) {}

  /* ── Segments (literal routes first) ───────────────────────────────────── */

  @CrmStaff() @Get('segments')
  listSegments(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }) {
    return this.segments.list(accessOf(c, u, m));
  }

  @CrmManagers() @Post('segments')
  createSegment(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Body() dto: SegmentDto,
  ) {
    return this.segments.create(accessOf(c, u, m), dto);
  }

  @CrmStaff() @Get('segments/:id')
  getSegment(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
  ) {
    return this.segments.get(accessOf(c, u, m), id);
  }

  @CrmManagers() @Put('segments/:id')
  updateSegment(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
    @Body() dto: SegmentDto,
  ) {
    return this.segments.update(accessOf(c, u, m), id, dto);
  }

  @CrmManagers() @Delete('segments/:id')
  deleteSegment(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
    @Body() dto: Requested,
  ) {
    return this.segments.remove(accessOf(c, u, m), id, dto.requestId);
  }

  @CrmStaff() @Get('segments/:id/members')
  segmentMembers(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
    @Query() q: CrmPageQuery,
  ) {
    return this.segments.members(accessOf(c, u, m), id, q);
  }

  @CrmStaff() @Get('segments/:id/statistics')
  segmentStatistics(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
  ) {
    return this.segments.statistics(accessOf(c, u, m), id);
  }

  /* ── Customers ─────────────────────────────────────────────────────────── */

  @CrmStaff() @Get()
  list(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Query() q: CrmPageQuery,
  ) {
    return this.customers.list(accessOf(c, u, m), q);
  }

  @CrmStaff() @Post()
  create(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Body() dto: CustomerDto,
  ) {
    return this.customers.create(accessOf(c, u, m), dto);
  }

  @CrmStaff() @Get(':id')
  get(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
  ) {
    return this.customers.get(accessOf(c, u, m), id);
  }

  @CrmStaff() @Put(':id')
  update(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
    @Body() dto: CustomerDto,
  ) {
    return this.customers.update(accessOf(c, u, m), id, dto);
  }

  @CrmManagers() @Patch(':id/status')
  setStatus(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
    @Body() dto: CustomerStatusDto,
  ) {
    return this.customers.setStatus(accessOf(c, u, m), id, dto);
  }

  @CrmStaff() @Get(':id/orders')
  orders(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
    @Query() q: CrmPageQuery,
  ) {
    return this.customers.orders(accessOf(c, u, m), id, q);
  }

  @CrmStaff() @Get(':id/tier')
  tierHistory(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
  ) {
    return this.customers.tierHistory(accessOf(c, u, m), id);
  }

  @CrmManagers() @Post(':id/tier')
  setTier(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
    @Body() dto: ManualTierDto,
  ) {
    return this.customers.setTier(accessOf(c, u, m), id, dto);
  }
}
