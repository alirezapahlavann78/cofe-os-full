import type { AuthUser, CafeRole } from '@cafe/contracts/auth';
import { Injectable, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';

import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private readonly configService: ConfigService,
    private readonly reflector: Reflector,
  ) {
    super();
  }

  canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()])) {
      return true;
    }

    if (this.configService.get<string>('DEV_AUTH_ENABLED') === 'true') {
      const request = context.switchToHttp().getRequest();
      const roles = (this.configService.get<string>('DEV_AUTH_ROLES') ?? 'CAFE_OWNER')
        .split(',')
        .map((role) => role.trim())
        .filter(Boolean) as CafeRole[];
      request.user = {
        id: this.configService.get<string>('DEV_AUTH_USER_ID') ?? 'dev-user-1',
        email: 'dev@example.com',
        name: 'Dev User',
        cafeId: this.configService.get<string>('DEV_AUTH_CAFE_ID') ?? 'dev-cafe-1',
        roles,
      } satisfies AuthUser;
      return true;
    }

    return super.canActivate(context);
  }
}
