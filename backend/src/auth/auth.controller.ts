import type {
  CurrentUser as Profile,
  LogoutResponse,
  NativeSessionResponse,
  SessionResponse,
} from '@cafe/contracts/auth';
import { Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { AccountScope, CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';

import { LoginDto, RefreshDto, RegisterDto } from './auth.dto';
import { AuthService } from './auth.service';
import { cookie } from './cookies';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}
  private options(refresh: boolean) {
    return {
      httpOnly: true,
      secure: this.config.get('NODE_ENV') === 'production',
      sameSite: 'lax' as const,
      path: `/${this.config.get('API_PREFIX')}/${this.config.get('API_VERSION')}${refresh ? '/auth' : ''}`,
    };
  }
  private respond(
    req: Request,
    res: Response,
    pair: NativeSessionResponse,
  ): SessionResponse | NativeSessionResponse {
    if (req.get('X-Cafe-Client') !== 'web') return pair;
    res.cookie('cafe_access', pair.accessToken, { ...this.options(false), maxAge: this.auth.accessMs });
    res.cookie('cafe_refresh', pair.refreshToken, { ...this.options(true), maxAge: this.auth.refreshMs });
    return { user: pair.user };
  }
  private token(req: Request, dto: RefreshDto) {
    return req.get('X-Cafe-Client') === 'web' ? cookie(req, 'cafe_refresh') : dto.refreshToken;
  }
  @Public()
  @Post('register')
  async register(@Body() dto: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(req, res, await this.auth.register(dto));
  }
  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(req, res, await this.auth.login(dto));
  }
  @AccountScope()
  @Get('me')
  me(@CurrentUser() user: Profile): Profile {
    return user;
  }
  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = this.token(req, dto);
    if (!token) throw new UnauthorizedException();
    return this.respond(req, res, await this.auth.refresh(token));
  }
  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LogoutResponse> {
    const token = this.token(req, dto);
    const access = req.get('Authorization')?.replace(/^Bearer /i, '') ?? cookie(req, 'cafe_access');
    if (token || access) {
      try {
        await this.auth.logout(token, access);
      } catch (error) {
        if (!(error instanceof UnauthorizedException)) throw error;
      }
    }
    res.clearCookie('cafe_access', this.options(false));
    res.clearCookie('cafe_refresh', this.options(true));
    return { ok: true };
  }
}
