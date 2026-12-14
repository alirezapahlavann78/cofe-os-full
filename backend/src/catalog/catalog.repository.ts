import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { TERMINAL_STATUSES } from '../orders/policies/order-transition.policy';
import { PrismaService } from '../prisma/prisma.service';

import { SearchDto } from './catalog.dto';
export const ordered = [{ sortOrder: 'asc' as const }, { name: 'asc' as const }, { id: 'asc' as const }];
export const details = {
  variants: { orderBy: ordered },
  links: {
    include: { group: { include: { options: { orderBy: ordered } } } },
    orderBy: [{ group: { sortOrder: 'asc' as const } }, { groupId: 'asc' as const }],
  },
};
export const selling = {
  deletedAt: null,
  isActive: true,
  isAvailable: true,
  currency: { not: null },
  menuCategory: { visible: true, archived: false },
};
export const open = { deletedAt: null, status: { notIn: TERMINAL_STATUSES } };
function search(value?: string) {
  return { contains: value?.trim().replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
}
// Catalog edits are exclusive; simultaneous sales can share this lock until commit.
export async function lockCafe(tx: Prisma.TransactionClient, cafeId: string, edit = false) {
  const rows = await tx.$queryRaw<
    unknown[]
  >`SELECT id FROM "Cafe" WHERE id=${cafeId} AND "isActive" AND "deletedAt" IS NULL ${edit ? Prisma.sql`FOR UPDATE` : Prisma.sql`FOR SHARE`}`;
  if (!rows.length) throw new NotFoundException();
}
@Injectable()
export class CatalogRepository {
  constructor(readonly db: PrismaService) {}
  async edit<T>(cafeId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    try {
      return await this.db.$transaction(async (tx) => {
        await lockCafe(tx, cafeId, true);
        return fn(tx);
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === 'P2025') throw new NotFoundException();
        if (e.code === 'P2002') throw new ConflictException();
        if (e.code === 'P2003') throw new BadRequestException();
      }
      throw e;
    }
  }
  categories(cafeId: string, { filter, search: q }: SearchDto) {
    return this.db.category.findMany({
      where: {
        cafeId,
        archived: filter === 'all' ? undefined : filter === 'archived',
        visible: filter === 'visible' ? true : filter === 'hidden' ? false : undefined,
        ...(q && { OR: [{ name: search(q) }, { english: search(q) }] }),
      },
      include: { _count: { select: { products: { where: { deletedAt: null } } } } },
      orderBy: ordered,
    });
  }
  async products(cafeId: string, { page, limit, filter, search: q, categoryId }: SearchDto) {
    const where: Prisma.ProductWhereInput = {
      cafeId,
      categoryId,
      deletedAt: filter === 'archived' ? { not: null } : null,
      ...(filter === 'sale' && selling),
      ...(['active', 'inactive'].includes(filter) && { isActive: filter === 'active' }),
      ...(['available', 'unavailable'].includes(filter) && { isAvailable: filter === 'available' }),
      ...(q && { OR: [{ name: search(q) }, { sku: search(q) }, { tags: { has: q } }] }),
    };
    const [data, total] = await Promise.all([
      this.db.product.findMany({
        where,
        include: details,
        orderBy: [{ featured: 'desc' }, ...ordered],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.db.product.count({ where }),
    ]);
    return { data, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }
  async product(cafeId: string, id: string) {
    const row = await this.db.product.findFirst({ where: { id, cafeId }, include: details });
    if (!row) throw new NotFoundException();
    return row;
  }
  groups(cafeId: string) {
    return this.db.modifierGroup.findMany({
      where: { cafeId },
      include: { options: { orderBy: ordered } },
      orderBy: ordered,
    });
  }
  tables(cafeId: string, manage: boolean) {
    return this.db.cafeTable.findMany({
      where: { cafeId },
      orderBy: ordered,
      select: {
        id: true,
        name: true,
        section: true,
        capacity: true,
        description: true,
        sortOrder: true,
        isActive: true,
        token: manage,
        orders: { where: { cafeId, ...open }, select: { id: true } },
      },
    });
  }
}
