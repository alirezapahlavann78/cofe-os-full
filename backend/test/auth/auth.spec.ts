import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AuthService } from '../../src/auth/auth.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

const validPasswordHash = bcrypt.hashSync('password123', 4);
const invalidPasswordHash = bcrypt.hashSync('wrong-password', 4);

const mockPrisma = {
  user: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  cafeMembership: {
    upsert: vi.fn(),
  },
};

function createMockPrismaService(): PrismaService {
  return Object.assign(new PrismaService(), mockPrisma) as PrismaService;
}

describe('AuthService', () => {
  let authService: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    const prisma = createMockPrismaService();
    const jwtService = new JwtService({ secret: 'test-secret' });
    authService = new AuthService(prisma, jwtService);
  });

  describe('register', () => {
    it('should register a new user', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockResolvedValue({
        id: 'user-1',
        email: 'test@test.com',
        passwordHash: 'hashed',
        name: 'Test',
        cafeMemberships: [],
      });

      const result = await authService.register({ email: 'test@test.com', password: 'password123', name: 'Test' });

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(mockPrisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ email: 'test@test.com', name: 'Test' }),
        }),
      );
    });

    it('should throw ConflictException for duplicate email', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1' });

      await expect(
        authService.register({ email: 'test@test.com', password: 'password123', name: 'Test' }),
      ).rejects.toThrow('Email already registered');
    });
  });

  describe('login', () => {
    it('should login with valid credentials', async () => {
      const user = {
        id: 'user-1',
        email: 'test@test.com',
        passwordHash: validPasswordHash,
        name: 'Test',
        cafeMemberships: [],
      };
      mockPrisma.user.findUnique.mockResolvedValue(user);

      const result = await authService.login({ email: 'test@test.com', password: 'password123' });

      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
    });

    it('should throw UnauthorizedException for invalid email', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(authService.login({ email: 'test@test.com', password: 'password123' })).rejects.toThrow(
        'Invalid credentials',
      );
    });

    it('should throw UnauthorizedException for invalid password', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'test@test.com',
        passwordHash: invalidPasswordHash,
        name: 'Test',
        cafeMemberships: [],
      });

      await expect(authService.login({ email: 'test@test.com', password: 'password123' })).rejects.toThrow(
        'Invalid credentials',
      );
    });
  });

  describe('validateUser', () => {
    it('should return AuthUser for valid user', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'test@test.com',
        name: 'Test',
        cafeMemberships: [{ cafeId: 'cafe-1', role: 'CAFE_OWNER' as const, cafe: { id: 'cafe-1', name: 'Cafe' } }],
      });

      const result = await authService.validateUser('user-1');

      expect(result).not.toBeNull();
      expect(result!.id).toBe('user-1');
      expect(result!.roles).toContain('CAFE_OWNER');
    });

    it('should return null for non-existent user', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      const result = await authService.validateUser('non-existent');

      expect(result).toBeNull();
    });
  });
});
