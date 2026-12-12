import type { CafeRole } from '@cafe/contracts/auth';
import type { ExecutionContext } from '@nestjs/common';
import { createParamDecorator } from '@nestjs/common';

export const CurrentCafe = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest();
    return request.cafeId;
  },
);

export const CurrentCafeMembership = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): { cafeId: string; role: CafeRole; cafeName: string } | undefined => {
    const request = ctx.switchToHttp().getRequest();
    return request.cafeMembership ? {
      cafeId: request.cafeMembership.cafeId,
      role: request.cafeMembership.role as CafeRole,
      cafeName: request.cafeMembership.cafe?.name,
    } : undefined;
  },
);