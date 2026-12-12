import type { CafeMembership, CurrentUser } from '@cafe/contracts/auth';
import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { ACCOUNT_SCOPE } from '../../common/decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';

export type CafeRequest = Request & { user: CurrentUser; cafeId?: string; cafeMembership?: CafeMembership };

@Injectable()
export class CafeTenancyGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride(IS_PUBLIC_KEY, targets)) return true;
    const req = context.switchToHttp().getRequest<CafeRequest>();
    // JwtStrategy loads only current, active staff memberships on each request.
    const candidates = [
      req.headers['x-cafe-id'],
      req.params.cafeId,
      req.query.cafeId,
      req.body?.cafeId,
    ].filter((v) => v !== undefined);
    if (candidates.some((v) => typeof v !== 'string' || !v || v !== candidates[0]))
      throw new ForbiddenException();
    const id = candidates[0] ?? req.user.cafeId;
    const membership = req.user.memberships.find((m) => m.cafeId === id);
    if (!membership) {
      if (id || !this.reflector.getAllAndOverride(ACCOUNT_SCOPE, targets)) throw new ForbiddenException();
      return true;
    }
    req.cafeMembership = membership;
    req.cafeId = membership.cafeId;
    req.user.cafeId = membership.cafeId;
    req.user.roles = [membership.role];
    return true;
  }
}
