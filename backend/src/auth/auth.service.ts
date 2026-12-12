import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

import {
  CAFE_ROLES,
  type CafeRole,
  type CurrentUser,
  type LoginRequest,
  type NativeSessionResponse,
  type RegisterRequest,
} from '@cafe/contracts/auth';
import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';

import { PrismaService } from '../prisma/prisma.service';

const profileSelect = {
  id: true,
  email: true,
  name: true,
  cafeMemberships: {
    where: { isActive: true, cafe: { isActive: true, deletedAt: null }, role: { in: [...CAFE_ROLES] } },
    select: { cafeId: true, role: true, cafe: { select: { name: true } } },
  },
} satisfies Prisma.UserSelect;
type Profile = Prisma.UserGetPayload<{ select: typeof profileSelect }>;
function profile(user: Profile): CurrentUser {
  const memberships = user.cafeMemberships.map((m) => ({
    cafeId: m.cafeId,
    cafeName: m.cafe.name,
    role: m.role as CafeRole,
  }));
  const active = memberships.length === 1 ? memberships[0] : undefined;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    memberships,
    cafeId: active?.cafeId,
    roles: active ? [active.role] : [],
  };
}
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const activeUser = { isActive: true, deletedAt: null };

@Injectable()
export class AuthService {
  private readonly dummyHash = bcrypt.hashSync(randomBytes(32).toString('hex'), 12);
  readonly accessMs: number;
  readonly refreshMs: number;
  private readonly refreshKey: string;
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    this.accessMs = parseInt(config.getOrThrow('JWT_EXPIRES_IN'), 10) * 60000;
    this.refreshMs = parseInt(config.getOrThrow('JWT_REFRESH_EXPIRES_IN'), 10) * 86400000;
    this.refreshKey = config.getOrThrow('JWT_REFRESH_SECRET');
  }
  async register(dto: RegisterRequest) {
    if (Buffer.byteLength(dto.password) > 72) throw new BadRequestException();
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            passwordHash,
            name: dto.name.trim(),
            phone: dto.phone,
            ...(dto.cafeName
              ? {
                  cafeMemberships: {
                    create: {
                      role: 'CAFE_OWNER',
                      cafe: {
                        create: { name: dto.cafeName.trim(), slug: randomUUID(), email, openingHours: {} },
                      },
                    },
                  },
                }
              : {}),
          },
          select: profileSelect,
        });
        return this.start(tx, user);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Email already registered');
      throw error;
    }
  }
  async login(dto: LoginRequest) {
    // Match the expression index without mutating legacy email spelling.
    const [user] = await this.prisma.$queryRaw<
      { id: string; passwordHash: string }[]
    >`SELECT id, "passwordHash" FROM "User" WHERE lower(btrim(email))=${dto.email.trim().toLowerCase()} AND "isActive" AND "deletedAt" IS NULL`;
    const matches = await bcrypt.compare(dto.password, user?.passwordHash ?? this.dummyHash);
    if (!user || !matches || Buffer.byteLength(dto.password) > 72)
      throw new UnauthorizedException('Invalid credentials');
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findFirst({
        where: { id: user.id, ...activeUser },
        select: profileSelect,
      });
      if (!current) throw new UnauthorizedException();
      return this.start(tx, current);
    });
  }
  private issue(user: Profile, sid: string, expiresAt: Date): NativeSessionResponse {
    const accessToken = this.jwt.sign({ sub: user.id, sid, kind: 'access' });
    const refreshToken = this.jwt.sign(
      { sub: user.id, sid, kind: 'refresh', jti: randomUUID() },
      {
        secret: this.refreshKey,
        expiresIn: Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000)),
      },
    );
    return { user: profile(user), accessToken, refreshToken };
  }
  private async start(tx: Prisma.TransactionClient, user: Profile) {
    const id = randomUUID();
    const expiresAt = new Date(Date.now() + this.refreshMs);
    const pair = this.issue(user, id, expiresAt);
    await tx.session.create({
      data: { id, userId: user.id, refreshHash: digest(pair.refreshToken), expiresAt },
    });
    return pair;
  }
  async validateUser(id: string, sessionId: string): Promise<CurrentUser> {
    const user = await this.prisma.user.findFirst({
      where: {
        id,
        ...activeUser,
        sessions: { some: { id: sessionId, revokedAt: null, expiresAt: { gt: new Date() } } },
      },
      select: profileSelect,
    });
    if (!user) throw new UnauthorizedException();
    return profile(user);
  }
  private verifyRefresh(token: string) {
    try {
      const claims = this.jwt.verify<{ kind: string; sid: string; sub: string }>(token, {
        secret: this.refreshKey,
        algorithms: ['HS256'],
      });
      if (claims.kind !== 'refresh' || !claims.sid || !claims.sub) throw new UnauthorizedException();
      return claims;
    } catch {
      throw new UnauthorizedException();
    }
  }
  async refresh(token: string) {
    const { sid, sub } = this.verifyRefresh(token);
    const pair = await this.prisma.$transaction(async (tx) => {
      const session = await tx.session.findFirst({
        where: { id: sid, userId: sub, revokedAt: null, expiresAt: { gt: new Date() }, user: activeUser },
        select: { refreshHash: true, expiresAt: true, user: { select: profileSelect } },
      });
      if (!session) return null;
      const hash = digest(token);
      if (timingSafeEqual(Buffer.from(hash), Buffer.from(session.refreshHash))) {
        const next = this.issue(session.user, sid, session.expiresAt);
        const update = await tx.session.updateMany({
          where: { id: sid, refreshHash: hash, revokedAt: null, expiresAt: { gt: new Date() } },
          data: { refreshHash: digest(next.refreshToken) },
        });
        if (update.count === 1) return next;
      }
      // Signed but no longer current, including concurrent rotations. Commit before rejecting.
      await tx.session.updateMany({
        where: { id: sid, userId: sub, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return null;
    });
    if (!pair) throw new UnauthorizedException();
    return pair;
  }
  private verifyAccess(token: string) {
    try {
      const claims = this.jwt.verify<{ kind: string; sid: string; sub: string }>(token, {
        algorithms: ['HS256'],
      });
      if (claims.kind !== 'access' || !claims.sid || !claims.sub) throw new UnauthorizedException();
      return claims;
    } catch {
      throw new UnauthorizedException();
    }
  }
  async logout(token?: string, access?: string) {
    if (!token && !access) return;
    const { sid, sub } = token ? this.verifyRefresh(token) : this.verifyAccess(access);

    await this.prisma.session.updateMany({
      where: { id: sid, userId: sub, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
