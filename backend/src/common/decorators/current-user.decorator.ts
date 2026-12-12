import type { AuthUser } from '@cafe/contracts/auth';
import type { ExecutionContext } from '@nestjs/common';
import { createParamDecorator, SetMetadata } from '@nestjs/common';

export const CurrentUser = createParamDecorator(
  (data: keyof AuthUser | undefined, ctx: ExecutionContext): AuthUser | AuthUser[keyof AuthUser] => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as AuthUser;
    return data ? user?.[data] : user;
  },
);
// Explicit opt-out from cafe scope, never from authentication.
export const ACCOUNT_SCOPE = 'accountScope';
export const AccountScope = () => SetMetadata(ACCOUNT_SCOPE, true);
