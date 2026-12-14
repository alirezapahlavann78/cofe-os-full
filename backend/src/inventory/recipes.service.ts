import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import type { RecipeDto } from './inventory.dto';
import type { Access } from './inventory.policy';
import { PAGE, meta, textSearch, type Tx } from './inventory.repository';
import { InventoryService } from './inventory.service';
import { Q4, convert, fmtQ } from './units';

type Query = Record<string, string | number | undefined>;
const includeRecipe = {
  product: { select: { name: true, basePrice: true, currency: true, deletedAt: true } },
  variant: { select: { name: true, price: true } },
  lines: { include: { ingredient: { select: { name: true, code: true, baseUnit: true } } }, orderBy: { id: 'asc' as const } },
} satisfies Prisma.RecipeInclude;

@Injectable()
export class RecipesService {
  constructor(private readonly base: InventoryService) {}
  private tx<T>(fn: (tx: Tx) => Promise<T>) { return this.base.tx(fn); }
  async list(access: Access, q: Query) {
    const page = Number(q.page ?? PAGE.page), limit = Number(q.limit ?? PAGE.limit), search = textSearch(q.search as string | undefined);
    const where: Prisma.RecipeWhereInput = {
      cafeId: access.cafeId,
      ...(q.productId && { productId: String(q.productId) }),
      ...(q.filter === 'archived' ? { active: false } : q.filter === 'all' ? {} : { active: true }),
      ...(search && { product: { name: { contains: search, mode: 'insensitive' } } }),
    };
    const [rows, total] = await Promise.all([
      this.base.repo.db.recipe.findMany({ where, include: includeRecipe, orderBy: [{ product: { name: 'asc' } }, { variantKey: 'asc' }, { version: 'desc' }], skip: (page - 1) * limit, take: limit }),
      this.base.repo.db.recipe.count({ where }),
    ]);
    const products = await this.base.repo.db.product.findMany({ where: { cafeId: access.cafeId, deletedAt: null }, select: { id: true, name: true, variants: { select: { id: true, name: true } }, recipes: { where: { active: true }, select: { id: true, variantKey: true } } }, orderBy: { name: 'asc' } });
    const configured = new Set(products.flatMap((p) => p.recipes.map((r) => r.variantKey)));
    const missing = products.flatMap((p) => {
      const gaps: string[] = [];
      if (!configured.has('')) gaps.push(p.name);
      if (p.variants.some((v) => !configured.has(v.id))) gaps.push(p.name + ' · تنوع');
      return gaps;
    });
    return { data: rows.map((r) => this.present(r)), meta: meta(page, limit, total), missing, products: products.map(({ id, name, variants }) => ({ id, name, variants })) };
  }
  async get(access: Access, id: string) {
    const r = await this.base.repo.db.recipe.findFirst({ where: { id, cafeId: access.cafeId }, include: includeRecipe });
    if (!r) throw new NotFoundException();
    return this.present(r);
  }
  present(r: Prisma.RecipeGetPayload<{ include: typeof includeRecipe }>) {
    const cost = r.lines.reduce((s, l) => s.add(new Decimal(l.quantity.toString()).mul(l.unitCost.toString())), new Decimal(0)).toDecimalPlaces(2);
    const price = new Decimal(String(r.variant?.price ?? r.product.basePrice));
    return { ...r, cost: cost.toString(), price: price.toString(), estimatedMargin: !price.isZero() ? cost.div(price).mul(100).toDecimalPlaces(1).toString() : null, estimateIncomplete: r.lines.some((l) => new Decimal(l.unitCost.toString()).isZero()) || !r.product.currency };
  }
  /** Creating a version deactivates the prior matching product/variant recipe; old rows are never edited. */
  save(access: Access, dto: RecipeDto) {
    return this.tx(async (tx) => {
      const product = await tx.product.findFirst({ where: { id: dto.productId, cafeId: access.cafeId, deletedAt: null } });
      if (!product) throw new BadRequestException('PRODUCT_INVALID');
      if (dto.variantId) {
        if (!(await tx.variant.findFirst({ where: { id: dto.variantId, productId: product.id, cafeId: access.cafeId } }))) throw new BadRequestException('VARIANT_INVALID');
      }
      const variantKey = dto.variantId ?? '';
      const uniqueIngredients = [...new Set(dto.lines.map((l) => l.ingredientId))];
      if (uniqueIngredients.length !== dto.lines.length) throw new BadRequestException('DUPLICATE_INGREDIENT');
      const ingredients = await tx.ingredient.findMany({ where: { cafeId: access.cafeId, id: { in: uniqueIngredients }, archivedAt: null, isActive: true } });
      if (ingredients.length !== uniqueIngredients.length) throw new BadRequestException('INGREDIENT_INVALID');
      const costs = await this.knownCosts(tx, access.cafeId, uniqueIngredients);
      const last = await tx.recipe.findFirst({ where: { cafeId: access.cafeId, productId: product.id, variantKey }, orderBy: { version: 'desc' }, select: { version: true } });
      const lines = dto.lines.map((l) => {
        const ing = ingredients.find((i) => i.id === l.ingredientId)!;
        const qty = Q4(l.quantity);
        if (!qty.gt(0)) throw new BadRequestException('QUANTITY_INVALID');
        return { ingredientId: ing.id, quantity: fmtQ(convert(qty, l.unit, ing.baseUnit)), enteredQuantity: fmtQ(qty), enteredUnit: l.unit, unitCost: costs.get(ing.id) ?? '0' };
      });
      await tx.recipe.updateMany({ where: { cafeId: access.cafeId, productId: product.id, variantKey, active: true }, data: { active: false } });
      const created = await tx.recipe.create({
        data: { cafeId: access.cafeId, productId: product.id, variantId: dto.variantId ?? null, variantKey, version: (last?.version ?? 0) + 1, active: dto.active, notes: dto.notes, createdBy: access.userId, lines: { create: lines } },
        include: includeRecipe,
      });
      return this.present(created);
    });
  }
  /** Last known cost: weighted-average balance cost where a movement exists, else supplier last purchase cost. */
  private async knownCosts(tx: Tx, cafeId: string, ids: string[]) {
    const map = new Map<string, string>();
    const balances = await tx.stockBalance.findMany({ where: { cafeId, ingredientId: { in: ids }, avgCost: { gt: 0 } }, orderBy: { lastMovementAt: 'desc' } });
    for (const b of balances) if (!map.has(b.ingredientId)) map.set(b.ingredientId, b.avgCost.toString());
    const links = await tx.supplierIngredient.findMany({ where: { cafeId, ingredientId: { in: ids }, lastCost: { not: null } }, orderBy: { createdAt: 'desc' } });
    for (const l of links) if (!map.has(l.ingredientId) && l.lastCost) map.set(l.ingredientId, l.lastCost.toString());
    return map;
  }
  async available(access: Access, branchId: string) {
    await this.base.branch(access, branchId);
    const rows = await this.base.repo.db.recipe.findMany({
      where: { cafeId: access.cafeId, active: true },
      include: { product: { select: { name: true, isAvailable: true, isActive: true, deletedAt: true } }, variant: { select: { name: true, isAvailable: true } }, lines: { include: { ingredient: { select: { name: true, baseUnit: true } } } } },
    });
    const balances = await this.base.repo.db.stockBalance.findMany({ where: { cafeId: access.cafeId, branchId }, select: { ingredientId: true, quantity: true, inTransit: true } });
    return rows.map((r) => {
      const shortages = r.lines.flatMap((l) => {
        const bal = balances.find((b) => b.ingredientId === l.ingredientId);
        const have = bal ? new Decimal(bal.quantity.toString()) : new Decimal(0);
        const need = new Decimal(l.quantity.toString());
        return have.lt(need) ? [{ ingredient: l.ingredient.name, unit: l.ingredient.baseUnit, need: need.toString(), have: have.toString() }] : [];
      });
      return { recipeId: r.id, productId: r.productId, product: r.product.name, variantId: r.variantId, variant: r.variant?.name ?? null, version: r.version, available: shortages.length === 0 && r.product.isAvailable && r.product.isActive && !r.product.deletedAt, shortages };
    });
  }
}
