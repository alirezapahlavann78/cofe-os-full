import type { CafeRole } from '@cafe/contracts/auth';
import { Injectable, CanActivate, ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';

import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class CafeTenancyGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()])) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as { id: string; roles: CafeRole[]; cafeRoles?: CafeRole[]; allCafeMemberships?: Array<{ cafeId: string; cafeName: string; role: CafeRole }> } | undefined;

    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }

    const isAuthPath = request.url.startsWith('/api/v1/auth');
    if (isAuthPath) {
      return true;
    }

    const requestedCafeId = this.extractCafeId(request);

    if (this.configService.get<string>('DEV_AUTH_ENABLED') === 'true') {
      const configuredCafeId = this.configService.get<string>('DEV_AUTH_CAFE_ID') ?? 'dev-cafe-1';
      if (requestedCafeId && requestedCafeId !== configuredCafeId) {
        throw new ForbiddenException('Access denied: User does not belong to this cafe');
      }
      const roles = (this.configService.get<string>('DEV_AUTH_ROLES') ?? 'CAFE_OWNER')
        .split(',')
        .map((role) => role.trim())
        .filter(Boolean) as CafeRole[];
      request.cafeMembership = {
        cafeId: configuredCafeId,
        role: roles[0] ?? 'CAFE_OWNER',
        cafe: { id: configuredCafeId, name: 'Development Cafe' },
      };
      request.cafeId = configuredCafeId;
      request.user.cafeRoles = roles;
      request.user.allCafeMemberships = [{ cafeId: configuredCafeId, cafeName: 'Development Cafe', role: roles[0] ?? 'CAFE_OWNER' }];
      return true;
    }

    const memberships = await this.prisma.cafeMembership.findMany({
      where: {
        userId: user.id,
        isActive: true,
        cafe: { isActive: true, deletedAt: null },
      },
      include: { cafe: true },
    });

    if (memberships.length === 0) {
      throw new ForbiddenException('User has no active cafe membership');
    }

    if (requestedCafeId) {
      const membership = memberships.find((candidate) => candidate.cafeId === requestedCafeId);
      if (!membership) {
        throw new ForbiddenException('Access denied: User does not belong to this cafe');
      }
      request.cafeMembership = membership;
      request.cafeId = requestedCafeId;
    } else {
      const membership = memberships[0];
      request.cafeMembership = membership;
      request.cafeId = membership.cafeId;
    }

    request.user.cafeRoles = [request.cafeMembership.role];
    request.user.allCafeMemberships = memberships.map((membership) => ({
      cafeId: membership.cafeId,
      cafeName: membership.cafe.name,
      role: membership.role,
    }));

    return true;
  }

  private extractCafeId(request: any): string | null {
    if (request.body?.cafeId) return request.body.cafeId;
    if (request.params?.cafeId) return request.params.cafeId;
    if (request.query?.cafeId) return request.query.cafeId;
    return null;
  }
}
