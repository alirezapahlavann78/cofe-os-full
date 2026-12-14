import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import type { Access } from './inventory.policy';
import { PAGE, InventoryRepository, meta, textSearch, settingsFor, type Tx } from './inventory.repository';
import { Q4, fmtQ } from './units';

const active = { archivedAt: null } as const;
type Query = Record<string, string | number | undefined>;
@Injectable()
export class InventoryService {
  constructor(readonly repo: InventoryRepository) {}
  tx<T>(fn: (tx: Tx) => Promise<T>) { return this.repo.tx(fn); }
  manager(access: Access) { return access.role === 'CAFE_OWNER' || access.role === 'CAFE_MANAGER'; }
  /** Managers see every active branch of the selected cafe. Non-managers are limited when explicit grants exist. */
  async allowedBranches(tx: Tx, access: Access, branchIds?: string[]) {
    const branches = await tx.branch.findMany({
      where: { cafeId: access.cafeId, isActive: true, ...(branchIds ? { id: { in: branchIds } } : {}) },
      select: { id: true, name: true, currency: true },
      orderBy: { name: 'asc' },
    });
    if (branchIds && branches.length !== new Set(branchIds).size) throw new NotFoundException('BRANCH_NOT_FOUND');
    if (this.manager(access)) return branches;
    const membership = await tx.cafeMembership.findUnique({ where: { userId_cafeId: { userId: access.userId, cafeId: access.cafeId } }, select: { id: true } });
    if (!membership) throw new ForbiddenException();
    const grants = await tx.branchAccess.findMany({ where: { cafeId: access.cafeId, membershipId: membership.id }, select: { branchId: true } });
    if (!grants.length) return branches;
    const allowed = new Set(grants.map((g) => g.branchId));
    const visible = branches.filter((b) => allowed.has(b.id));
    if (branchIds && visible.length !== new Set(branchIds).size) throw new ForbiddenException('BRANCH_FORBIDDEN');
    return visible;
  }
  async branch(access: Access, branchId: string, tx: Tx = this.repo.db as unknown as Tx) {
    const rows = await this.allowedBranches(tx, access, [branchId]);
    if (!rows.length) throw new ForbiddenException('BRANCH_FORBIDDEN');
    return rows[0];
  }
  async branches(access: Access) {
    const tx = this.repo.db as unknown as Tx;
    const rows = await this.allowedBranches(tx, access);
    const ids = rows.map((r) => r.id);
    const counts = await tx.stockBalance.groupBy({ by: ['branchId'], where: { cafeId: access.cafeId, branchId: { in: ids } }, _count: { _all: true } });
    return rows.map((r) => ({ ...r, trackedIngredients: counts.find((c) => c.branchId === r.id)?._count._all ?? 0 }));
  }
  branchList(access: Access) {
    return this.repo.db.branch.findMany({ where: { cafeId: access.cafeId }, orderBy: [{ isActive: 'desc' }, { name: 'asc' }], include: { _count: { select: { stockBalances: true, purchaseOrders: true, orders: true } } } });
  }
  async saveBranch(access: Access, data: Prisma.BranchUncheckedCreateInput, id?: string) {
    if (!this.manager(access)) throw new ForbiddenException();
    return this.tx((tx) => {
      const body = { name: data.name, code: data.code, address: data.address, phone: data.phone, contactName: data.contactName, openingHours: data.openingHours, currency: data.currency, isActive: data.isActive };
      return id ? tx.branch.update({ where: { id, cafeId: access.cafeId }, data: body }) : tx.branch.create({ data: { ...body, cafeId: access.cafeId } });
    });
  }
  async setBranchAccess(access: Access, dto: { membershipId: string; branchIds: string[] }) {
    if (!this.manager(access)) throw new ForbiddenException();
    return this.tx(async (tx) => {
      const member = await tx.cafeMembership.findFirst({ where: { id: dto.membershipId, cafeId: access.cafeId } });
      if (!member) throw new NotFoundException();
      const unique = [...new Set(dto.branchIds)];
      if ((await tx.branch.count({ where: { cafeId: access.cafeId, id: { in: unique } } })) !== unique.length) throw new BadRequestException('BRANCH_INVALID');
      await tx.branchAccess.deleteMany({ where: { cafeId: access.cafeId, membershipId: dto.membershipId } });
      if (unique.length) await tx.branchAccess.createMany({ data: unique.map((branchId) => ({ cafeId: access.cafeId, membershipId: dto.membershipId, branchId })) });
      return { count: unique.length };
    });
  }
  memberships(access: Access) {
    if (!this.manager(access)) throw new ForbiddenException();
    return this.repo.db.cafeMembership.findMany({ where: { cafeId: access.cafeId, isActive: true }, select: { id: true, user: { select: { name: true, email: true } }, role: true, branchAccess: { select: { branchId: true } } }, orderBy: { createdAt: 'asc' } });
  }
  settings(access: Access) {
    return settingsFor(this.repo.db as unknown as Tx, access.cafeId);
  }
  async saveSettings(access: Access, data: { negativeStockPolicy: 'BLOCK' | 'ALLOW' | 'MANAGER_OVERRIDE'; expiryAlertDays: number }) {
    if (!this.manager(access)) throw new ForbiddenException();
    return this.repo.db.inventorySettings.upsert({ where: { cafeId: access.cafeId }, update: data, create: { cafeId: access.cafeId, ...data } });
  }
  categories(access: Access, q: Query) {
    const search = textSearch(q.search as string | undefined);
    return this.repo.db.ingredientCategory.findMany({
      where: { cafeId: access.cafeId, archived: q.filter === 'all' ? undefined : q.filter === 'archived', isActive: q.filter === 'inactive' ? false : undefined, ...(search && { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { english: { contains: search, mode: 'insensitive' as const } }] }) },
      include: { _count: { select: { ingredients: { where: active } } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });
  }
  saveCategory(access: Access, data: Prisma.IngredientCategoryUncheckedCreateInput, id?: string) {
    if (!this.manager(access)) throw new ForbiddenException();
    const body = { name: data.name, english: data.english, description: data.description, isActive: data.isActive, archived: data.archived, sortOrder: data.sortOrder };
    return this.tx((tx) => id ? tx.ingredientCategory.update({ where: { id, cafeId: access.cafeId }, data: body }) : tx.ingredientCategory.create({ data: { ...body, cafeId: access.cafeId } }));
  }
  async reorderCategories(access: Access, ids: string[]) {
    if (!this.manager(access)) throw new ForbiddenException();
    return this.tx(async (tx) => {
      if ((await tx.ingredientCategory.count({ where: { cafeId: access.cafeId, id: { in: ids } } })) !== ids.length) throw new NotFoundException();
      for (const [i, id] of ids.entries()) await tx.ingredientCategory.update({ where: { id, cafeId: access.cafeId }, data: { sortOrder: i } });
      return { count: ids.length };
    });
  }
  async ingredients(access: Access, q: Query) {
    const page = Number(q.page ?? PAGE.page), limit = Number(q.limit ?? PAGE.limit), search = textSearch(q.search as string | undefined);
    const where: Prisma.IngredientWhereInput = {
      cafeId: access.cafeId, ...(q.categoryId && { categoryId: String(q.categoryId) }),
      archivedAt: q.filter === 'archived' ? { not: null } : q.filter === 'all' ? undefined : null,
      ...(q.filter === 'active' && { isActive: true }), ...(q.filter === 'inactive' && { isActive: false }),
      ...(search && { OR: [{ name: { contains: search, mode: 'insensitive' } }, { english: { contains: search, mode: 'insensitive' } }, { code: { contains: search, mode: 'insensitive' } }] }),
    };
    const [data, total] = await Promise.all([
      this.repo.db.ingredient.findMany({ where, include: { category: { select: { name: true } }, defaultSupplier: { select: { name: true } } }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
      this.repo.db.ingredient.count({ where }),
    ]);
    return { data, meta: meta(page, limit, total) };
  }
  async ingredient(access: Access, id: string) {
    const r = await this.repo.db.ingredient.findFirst({ where: { id, cafeId: access.cafeId }, include: { category: { select: { name: true } }, defaultSupplier: { select: { name: true, id: true } }, supplierLinks: { include: { supplier: { select: { name: true, id: true } } } } } });
    if (!r) throw new NotFoundException();
    return r;
  }
  async saveIngredient(access: Access, data: Omit<Prisma.IngredientUncheckedCreateInput, 'minStock' | 'preferredStock'> & { minStock?: string; preferredStock?: string }, id?: string) {
    if (!this.manager(access)) throw new ForbiddenException();
    const min = Q4(data.minStock ?? 0), preferred = Q4(data.preferredStock ?? 0);
    if (min.isNegative() || preferred.isNegative()) throw new BadRequestException('STOCK_INVALID');
    const body = { ...data, minStock: fmtQ(min), preferredStock: fmtQ(preferred) };
    delete (body as { cafeId?: string }).cafeId;
    return this.tx(async (tx) => {
      if (!(await tx.ingredientCategory.findFirst({ where: { id: data.categoryId, cafeId: access.cafeId, archived: false } }))) throw new BadRequestException('CATEGORY_INVALID');
      if (data.defaultSupplierId && !(await tx.supplier.findFirst({ where: { id: data.defaultSupplierId, cafeId: access.cafeId, archivedAt: null } }))) throw new BadRequestException('SUPPLIER_INVALID');
      if (id) {
        const existing = await tx.ingredient.findFirst({ where: { id, cafeId: access.cafeId } });
        if (!existing) throw new NotFoundException();
        if (existing.baseUnit !== data.baseUnit && (await tx.stockMovement.count({ where: { cafeId: access.cafeId, ingredientId: id } }) || await tx.recipeLine.count({ where: { cafeId: access.cafeId, ingredientId: id } })))
          throw new BadRequestException('UNIT_LOCKED');
        return tx.ingredient.update({ where: { id, cafeId: access.cafeId }, data: body });
      }
      return tx.ingredient.create({ data: { ...body, cafeId: access.cafeId } });
    });
  }
  archiveIngredient(access: Access, id: string, archived: boolean) {
    if (!this.manager(access)) throw new ForbiddenException();
    return this.repo.db.ingredient.update({ where: { id, cafeId: access.cafeId }, data: { archivedAt: archived ? new Date() : null, ...(archived && { isActive: false }) } });
  }
  suppliers(access: Access, q: Query) {
    const search = textSearch(q.search as string | undefined);
    return this.repo.db.supplier.findMany({
      where: { cafeId: access.cafeId, archivedAt: q.filter === 'archived' ? { not: null } : q.filter === 'all' ? undefined : null, isActive: q.filter === 'inactive' ? false : undefined, ...(search && { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { code: { contains: search, mode: 'insensitive' as const } }, { contactName: { contains: search, mode: 'insensitive' as const } }] }) },
      include: { _count: { select: { ingredients: true, purchaseOrders: true } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }
  async supplier(access: Access, id: string) {
    const s = await this.repo.db.supplier.findFirst({ where: { id, cafeId: access.cafeId }, include: { ingredients: { include: { ingredient: { select: { name: true, code: true, baseUnit: true } } } }, purchaseOrders: { orderBy: { createdAt: 'desc' }, take: 30, select: { id: true, number: true, status: true, currency: true, createdAt: true } } } });
    if (!s) throw new NotFoundException();
    return s;
  }
  saveSupplier(access: Access, data: Omit<Prisma.SupplierUncheckedCreateInput, 'createdAt' | 'updatedAt'> & { ingredientIds?: string[] }, id?: string) {
    if (!this.manager(access)) throw new ForbiddenException();
    const { ingredientIds, ...fields } = data;
    return this.tx(async (tx) => {
      const body = { name: fields.name, code: fields.code, contactName: fields.contactName, phone: fields.phone, email: fields.email, address: fields.address, notes: fields.notes, isActive: fields.isActive };
      const saved = id ? await tx.supplier.update({ where: { id, cafeId: access.cafeId }, data: body }) : await tx.supplier.create({ data: { ...body, cafeId: access.cafeId } });
      if (ingredientIds) await this.setSupplierIngredientsTx(tx, access.cafeId, saved.id, ingredientIds);
      return saved;
    });
  }
  async setSupplierIngredientsTx(tx: Tx, cafeId: string, supplierId: string, ingredientIds: string[]) {
    const unique = [...new Set(ingredientIds)];
    if ((await tx.ingredient.count({ where: { cafeId, id: { in: unique } } })) !== unique.length) throw new BadRequestException('INGREDIENT_INVALID');
    await tx.supplierIngredient.deleteMany({ where: { cafeId, supplierId, ingredientId: { notIn: unique } } });
    for (const ingredientId of unique)
      await tx.supplierIngredient.upsert({ where: { supplierId_ingredientId: { supplierId, ingredientId } }, update: {}, create: { cafeId, supplierId, ingredientId } });
  }
  async setSupplierIngredients(access: Access, supplierId: string, ids: string[]) {
    if (!this.manager(access)) throw new ForbiddenException();
    return this.tx(async (tx) => {
      if (!(await tx.supplier.findFirst({ where: { id: supplierId, cafeId: access.cafeId } }))) throw new NotFoundException();
      await this.setSupplierIngredientsTx(tx, access.cafeId, supplierId, ids);
      return { count: [...new Set(ids)].length };
    });
  }
  async archiveSupplier(access: Access, id: string, archived: boolean) {
    if (!this.manager(access)) throw new ForbiddenException();
    return this.repo.db.supplier.update({ where: { id, cafeId: access.cafeId }, data: { archivedAt: archived ? new Date() : null } });
  }
}
