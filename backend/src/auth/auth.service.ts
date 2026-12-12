import { AuthUser, CafeRole } from '@cafe/contracts/auth';
import { Injectable, UnauthorizedException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

import { PrismaService } from '../prisma/prisma.service';

export interface RegisterDto {
  email: string;
  password: string;
  name: string;
  phone?: string;
}

export interface LoginDto {
  email: string;
  password: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<TokenPair> {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (existingUser) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        name: dto.name,
        phone: dto.phone,
      },
    });

    return this.generateTokens(user);
  }

  async login(dto: LoginDto): Promise<TokenPair> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: {
        cafeMemberships: {
          where: { isActive: true },
          include: { cafe: true },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.generateTokens(user as any);
  }

  async refreshToken(userId: string): Promise<TokenPair> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        cafeMemberships: {
          where: { isActive: true },
          include: { cafe: true },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return this.generateTokens(user);
  }

  async validateUser(userId: string): Promise<AuthUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        cafeMemberships: {
          where: { isActive: true },
          include: { cafe: true },
        },
      },
    });

    if (!user) {
      return null;
    }

    return this.mapToAuthUser(user as any);
  }

  async addCafeMembership(userId: string, cafeId: string, role: CafeRole): Promise<void> {
    await this.prisma.cafeMembership.upsert({
      where: {
        userId_cafeId: { userId, cafeId },
      },
      update: { role, isActive: true },
      create: { userId, cafeId, role },
    });
  }

  private generateTokens(user: any): TokenPair {
    const primaryMembership = user.cafeMemberships?.[0];
    const payload: AuthUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      cafeId: primaryMembership?.cafeId,
      roles: (user.cafeMemberships ?? []).map((m) => m.role),
    };

    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.jwtService.sign(payload, {
      secret: process.env.JWT_REFRESH_SECRET,
      expiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
    });

    return { accessToken, refreshToken };
  }

  private mapToAuthUser(user: any): AuthUser {
    const primaryMembership = user.cafeMemberships?.[0];
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      cafeId: primaryMembership?.cafeId,
      roles: (user.cafeMemberships ?? []).map((m) => m.role),
    };
  }
}