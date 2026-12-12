import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { AuthService } from '../auth.service';
import { cookie } from '../cookies';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly auth: AuthService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (req) => cookie(req, 'cafe_access') ?? null,
      ]),
      algorithms: ['HS256'],
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow('JWT_SECRET'),
    });
  }
  validate(payload: { kind: string; sid: string; sub: string; exp: number }) {
    if (payload.kind !== 'access' || !payload.sid || !payload.sub || !payload.exp)
      throw new UnauthorizedException();
    return this.auth.validateUser(payload.sub, payload.sid);
  }
}
