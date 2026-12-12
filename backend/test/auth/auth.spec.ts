import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { AuthService } from '../../src/auth/auth.service';
import { RegisterDto } from '../../src/auth/auth.dto';
import { JwtStrategy } from '../../src/auth/strategies/jwt.strategy';
import { ValidationPipe } from '../../src/common/pipes/validation.pipe';
import type { PrismaService } from '../../src/prisma/prisma.service';
import { validateEnvironment } from '../../src/config/environment';

const key = randomUUID();
const config = new ConfigService({
  JWT_SECRET: key,
  JWT_REFRESH_SECRET: randomUUID(),
  JWT_EXPIRES_IN: '15m',
  JWT_REFRESH_EXPIRES_IN: '7d',
});
const jwt = new JwtService({ secret: key, signOptions: { expiresIn: '15m' } });
const input = { name: 'Test', email: 'Owner@Example.com', password: randomUUID(), cafeName: 'A cafe' };
const user = {
  id: 'a',
  email: 'owner@example.com',
  name: 'Test',
  cafeMemberships: [{ role: 'CAFE_OWNER', cafeId: 'a', cafe: { name: 'Cafe' } }],
};
const db = {
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
  user: { create: vi.fn(), findFirst: vi.fn() },
  session: { create: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
};
const service = new AuthService(db as unknown as PrismaService, jwt, config);
const strategy = new JwtStrategy(config, service);
const hash = bcrypt.hashSync(input.password, 4);
beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation((fn) => fn(db));
  db.user.create.mockResolvedValue(user);
  db.user.findFirst.mockResolvedValue(user);
  db.$queryRaw.mockResolvedValue([{ id: 'a', passwordHash: hash }]);
  db.session.updateMany.mockResolvedValue({ count: 1 });
});
describe('AuthService', () => {
  it('requires independent signing keys and explicit production origins', () => {
    const settings = {
      DATABASE_URL: 'postgresql://localhost/test',
      NODE_ENV: 'production',
      JWT_SECRET: key,
      JWT_REFRESH_SECRET: key,
      CORS_ORIGINS: 'https://example.com',
    };
    expect(() => validateEnvironment(settings)).toThrow();
    expect(() =>
      validateEnvironment({ ...settings, JWT_REFRESH_SECRET: randomUUID(), CORS_ORIGINS: '*' }),
    ).toThrow();
  });
  it('validates registration fields and rejects extra properties', async () => {
    const pipe = new ValidationPipe();
    for (const change of [
      { email: 'bad' },
      { name: ' ' },
      { password: 'short' },
      { role: 'CAFE_OWNER' },
      { cafeName: null },
    ]) {
      await expect(
        pipe.transform({ ...input, ...change }, { type: 'body', metatype: RegisterDto }),
      ).rejects.toThrow();
    }
  });
  it('normalizes email, hashes password, and nests owner onboarding with session creation', async () => {
    const pair = await service.register(input);
    const data = db.user.create.mock.calls[0][0].data;
    expect(data.email).toBe(user.email);
    expect(await bcrypt.compare(input.password, data.passwordHash)).toBe(true);
    expect(data.cafeMemberships.create.role).toBe('CAFE_OWNER');
    expect(db.session.create.mock.calls[0][0].data.refreshHash).toMatch(/^[a-f0-9]{64}$/);
    expect(pair.user.roles).toEqual(['CAFE_OWNER']);
    expect(pair.user).not.toHaveProperty('passwordHash');
  });
  it('handles a database-enforced duplicate account', async () => {
    db.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: '5' }),
    );
    await expect(service.register(input)).rejects.toThrow('Email already registered');
    expect(db.session.create).not.toHaveBeenCalled();
  });
  it('verifies signed access and loads current session membership', async () => {
    const pair = await service.login(input);
    const claims = jwt.verify(pair.accessToken);
    expect((await strategy.validate(claims)).cafeId).toBe('a');
    expect(() => jwt.verify(pair.accessToken, { clockTimestamp: claims.exp + 1 })).toThrow();
    expect(() => jwt.verify(pair.refreshToken)).toThrow();
    db.user.findFirst.mockResolvedValue(null);
    await expect(strategy.validate(claims)).rejects.toThrow();
  });
  it('rejects invalid password and missing account uniformly', async () => {
    await expect(service.login({ ...input, password: randomUUID() })).rejects.toThrow('Invalid credentials');
    db.$queryRaw.mockResolvedValue([]);
    await expect(service.login(input)).rejects.toThrow('Invalid credentials');
  });
  it('rotates once and commits family revocation on reuse', async () => {
    const pair = await service.login(input);
    const { refreshHash, id, expiresAt } = db.session.create.mock.calls[0][0].data;
    db.session.findFirst.mockResolvedValue({ refreshHash, expiresAt, user });
    const next = await service.refresh(pair.refreshToken);
    expect(next.refreshToken === pair.refreshToken).toBe(false);
    const update = db.session.updateMany.mock.calls[0][0];
    expect(update.where.refreshHash === refreshHash).toBe(true);
    db.session.findFirst.mockResolvedValue({ refreshHash: update.data.refreshHash, user });
    await expect(service.refresh(pair.refreshToken)).rejects.toThrow();
    expect(db.session.updateMany).toHaveBeenLastCalledWith({
      where: { id, userId: user.id, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(await db.$transaction.mock.results.at(-1)?.value).toBeNull();
  });
  it('rejects expired or revoked sessions and revokes only the current session on logout', async () => {
    const pair = await service.login(input);
    await service.logout(pair.refreshToken);
    expect(db.session.updateMany.mock.calls[0][0].where.id).toBe(jwt.verify(pair.accessToken).sid);
    db.session.findFirst.mockResolvedValue(null);
    await expect(service.refresh(pair.refreshToken)).rejects.toThrow();
    await expect(service.refresh(pair.accessToken)).rejects.toThrow();
  });
});
