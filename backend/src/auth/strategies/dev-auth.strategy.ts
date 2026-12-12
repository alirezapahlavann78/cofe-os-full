import { AuthUser, CafeRole } from '@cafe/contracts/auth';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-custom';

@Injectable()
export class DevAuthStrategy extends PassportStrategy(Strategy, 'dev-auth') {
  constructor(private readonly configService: ConfigService) {
    super();
  }

  validate(): AuthUser {
    if (this.configService.get<string>('DEV_AUTH_ENABLED') !== 'true') {
      throw new UnauthorizedException('Dev auth is disabled');
    }

    const userId = this.configService.get<string>('DEV_AUTH_USER_ID') ?? 'dev-user-1';
    const cafeId = this.configService.get<string>('DEV_AUTH_CAFE_ID') ?? 'dev-cafe-1';
    const roles = (this.configService.get<string>('DEV_AUTH_ROLES') ?? 'CAFE_OWNER').split(',') as CafeRole[];

    return {
      id: userId,
      email: 'dev@example.com',
      name: 'Dev User',
      cafeId,
      roles,
    };
  }
}