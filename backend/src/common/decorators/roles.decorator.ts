import type { CafeRole } from '@cafe/contracts/auth';
import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: CafeRole[]) => SetMetadata(ROLES_KEY, roles);