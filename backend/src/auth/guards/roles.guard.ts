import { CafeRole } from '@cafe/contracts/auth';
import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ROLES_KEY } from '../../common/decorators/roles.decorator';

import type { CafeRequest } from './cafe-tenancy.guard';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<CafeRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const { cafeMembership } = context.switchToHttp().getRequest<CafeRequest>();
    if (!cafeMembership || !requiredRoles.includes(cafeMembership.role)) throw new ForbiddenException();
    return true;
  }
}
