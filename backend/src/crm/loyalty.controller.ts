import type { AuthUser, CafeRole } from '@cafe/contracts/auth';
import { Body, Controller, Get, Param, Post, Put, Patch, Query } from '@nestjs/common';

import { CurrentCafe, CurrentCafeMembership } from '../common/decorators/current-cafe.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';

import {
  AdjustPointsDto,
  CrmPageQuery,
  ExpirePointsDto,
  LoyaltySettingsDto,
  RedemptionCancelDto,
  RedemptionCreateDto,
  RewardDto,
  RewardStatusDto,
  TierDto,
  TierReorderDto,
} from './crm.dto';
import { CRM_ROLES, MANAGERS, type Access } from './crm.policy';
import { LoyaltyService } from './loyalty.service';
import { RewardsService } from './rewards.service';
import { TiersService } from './tiers.service';

const CrmStaff = () => Roles(...CRM_ROLES);
const CrmManagers = () => Roles(...MANAGERS);

function accessOf(cafeId: string, user: AuthUser, membership?: { role: CafeRole }): Access {
  return { cafeId, userId: user.id, role: membership?.role ?? user.roles[0] ?? 'CAFE_STAFF' };
}

/** `/api/v1/loyalty` — settings, accounts, ledger, rewards, redemptions and tiers. */
@Controller('loyalty')
export class LoyaltyController {
  constructor(
    private readonly loyalty: LoyaltyService,
    private readonly rewards: RewardsService,
    private readonly tiers: TiersService,
  ) {}

  /* ── Settings ──────────────────────────────────────────────────────────── */

  @CrmStaff() @Get('settings')
  getSettings(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }) {
    return this.loyalty.getSettings(accessOf(c, u, m));
  }

  @CrmManagers() @Put('settings')
  putSettings(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Body() dto: LoyaltySettingsDto,
  ) {
    return this.loyalty.putSettings(accessOf(c, u, m), dto);
  }

  /* ── Accounts & ledger ─────────────────────────────────────────────────── */

  @CrmStaff() @Get('accounts')
  accounts(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Query() q: CrmPageQuery,
  ) {
    return this.loyalty.accounts(accessOf(c, u, m), q);
  }

  @CrmStaff() @Get('accounts/:customerId')
  account(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('customerId') customerId: string,
  ) {
    return this.loyalty.account(accessOf(c, u, m), customerId);
  }

  @CrmStaff() @Get('accounts/:customerId/ledger')
  customerLedger(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('customerId') customerId: string,
    @Query() q: CrmPageQuery,
  ) {
    return this.loyalty.ledger(accessOf(c, u, m), { ...q, customerId });
  }

  @CrmStaff() @Get('ledger')
  ledger(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Query() q: CrmPageQuery & { type?: string },
  ) {
    return this.loyalty.ledger(accessOf(c, u, m), q);
  }

  /* ── Points operations ─────────────────────────────────────────────────── */

  @CrmManagers() @Post('points/adjust')
  adjust(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Body() dto: AdjustPointsDto,
  ) {
    return this.loyalty.adjust(accessOf(c, u, m), dto);
  }

  @CrmManagers() @Post('points/expire')
  expire(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Body() dto: ExpirePointsDto,
  ) {
    return this.loyalty.expireBatch(accessOf(c, u, m), dto);
  }

  /* ── Rewards ───────────────────────────────────────────────────────────── */

  @CrmStaff() @Get('rewards')
  listRewards(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }) {
    return this.rewards.listRewards(accessOf(c, u, m));
  }

  @CrmManagers() @Post('rewards')
  createReward(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Body() dto: RewardDto,
  ) {
    return this.rewards.createReward(accessOf(c, u, m), dto);
  }

  @CrmManagers() @Put('rewards/:id')
  updateReward(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
    @Body() dto: RewardDto,
  ) {
    return this.rewards.updateReward(accessOf(c, u, m), id, dto);
  }

  @CrmManagers() @Patch('rewards/:id/status')
  rewardStatus(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
    @Body() dto: RewardStatusDto,
  ) {
    return this.rewards.setRewardStatus(accessOf(c, u, m), id, dto);
  }

  /* ── Redemptions ───────────────────────────────────────────────────────── */

  @CrmStaff() @Post('redemptions')
  redeem(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Body() dto: RedemptionCreateDto,
  ) {
    return this.rewards.redeem(accessOf(c, u, m), dto);
  }

  @CrmStaff() @Get('redemptions')
  listRedemptions(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Query() q: CrmPageQuery & { status?: string },
  ) {
    return this.rewards.listRedemptions(accessOf(c, u, m), q);
  }

  @CrmManagers() @Post('redemptions/:id/cancel')
  cancelRedemption(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
    @Body() dto: RedemptionCancelDto,
  ) {
    return this.rewards.cancelRedemption(accessOf(c, u, m), id, dto);
  }

  /* ── Tiers ─────────────────────────────────────────────────────────────── */

  @CrmStaff() @Get('tiers')
  listTiers(@CurrentCafe() c: string, @CurrentUser() u: AuthUser, @CurrentCafeMembership() m: { role: CafeRole }) {
    return this.tiers.list(accessOf(c, u, m));
  }

  @CrmManagers() @Post('tiers')
  createTier(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Body() dto: TierDto,
  ) {
    return this.tiers.create(accessOf(c, u, m), dto);
  }

  @CrmManagers() @Put('tiers/reorder')
  reorderTiers(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Body() dto: TierReorderDto,
  ) {
    return this.tiers.reorder(accessOf(c, u, m), dto);
  }

  @CrmManagers() @Put('tiers/:id')
  updateTier(
    @CurrentCafe() c: string,
    @CurrentUser() u: AuthUser,
    @CurrentCafeMembership() m: { role: CafeRole },
    @Param('id') id: string,
    @Body() dto: TierDto,
  ) {
    return this.tiers.update(accessOf(c, u, m), id, dto);
  }
}
