import { randomBytes } from 'node:crypto';

import { type PublicMenu } from '@cafe/contracts';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { AvailabilityDto, CategoryDto, GroupDto, ProductDto, TableDto } from './catalog.dto';
import { CatalogRepository, details, open, ordered, selling } from './catalog.repository';

@Injectable()
export class CatalogService {
  constructor(readonly repo: CatalogRepository) {}
  category(cafeId: string, data: CategoryDto, id?: string) {
    return this.repo.edit(cafeId, (tx) =>
      id
        ? tx.category.update({ where: { id, cafeId }, data })
        : tx.category.create({ data: { ...data, cafeId } }),
    );
  }
  group(cafeId: string, { options, ...data }: GroupDto, id?: string) {
    return this.repo.edit(cafeId, async (tx) => {
      if (
        data.min > data.max ||
        data.max > options.length ||
        (data.isAvailable && options.filter((o) => o.isAvailable).length < data.min)
      )
        throw new BadRequestException();
      if (
        id &&
        (await tx.productGroup.count({
          where: { cafeId, groupId: id, product: { currency: { not: data.currency } } },
        }))
      )
        throw new ConflictException();
      const group = id
        ? await tx.modifierGroup.update({ where: { id, cafeId }, data })
        : await tx.modifierGroup.create({ data: { ...data, cafeId } });
      if (id) await tx.modifierOption.deleteMany({ where: { groupId: id, cafeId } });
      await tx.modifierOption.createMany({ data: options.map((o) => ({ ...o, cafeId, groupId: group.id })) });
      return group;
    });
  }
  product(cafeId: string, { variants, groupIds, ...input }: ProductDto, id?: string) {
    return this.repo.edit(cafeId, async (tx) => {
      const category = await tx.category.findFirst({
        where: { cafeId, id: input.categoryId, archived: false },
      });
      if (
        !category ||
        (await tx.modifierGroup.count({
          where: { cafeId, id: { in: groupIds }, currency: input.currency },
        })) !== groupIds.length
      )
        throw new BadRequestException();
      const data = { ...input, sku: input.sku.trim() || null, category: category.name };
      const product = id
        ? await tx.product.update({ where: { id, cafeId }, data })
        : await tx.product.create({ data: { ...data, cafeId } });
      if (id) {
        await tx.variant.deleteMany({ where: { productId: id, cafeId } });
        await tx.productGroup.deleteMany({ where: { productId: id, cafeId } });
      }
      if (variants.length)
        await tx.variant.createMany({
          data: variants.map((v) => ({ ...v, sku: v.sku.trim() || null, cafeId, productId: product.id })),
        });
      if (groupIds.length)
        await tx.productGroup.createMany({
          data: groupIds.map((groupId) => ({ cafeId, groupId, productId: product.id })),
        });
      return product;
    });
  }
  archive(cafeId: string, id: string, archived: boolean) {
    return this.repo.edit(cafeId, (tx) =>
      tx.product.update({ where: { cafeId, id }, data: { deletedAt: archived ? new Date() : null } }),
    );
  }
  availability(cafeId: string, { ids, isAvailable }: AvailabilityDto) {
    return this.repo.edit(cafeId, async (tx) => {
      const result = await tx.product.updateMany({
        where: { id: { in: ids }, cafeId, deletedAt: null },
        data: { isAvailable },
      });
      if (result.count !== ids.length) throw new NotFoundException();
      return result;
    });
  }
  table(cafeId: string, data: TableDto, id?: string) {
    return this.repo.edit(cafeId, async (tx) => {
      if (!id) return tx.cafeTable.create({ data: { ...data, cafeId } });
      if (!data.isActive && (await tx.order.count({ where: { tableId: id, cafeId, ...open } })))
        throw new ConflictException();
      return tx.cafeTable.update({
        where: { id, cafeId },
        data: { ...data, ...(!data.isActive && { token: null }) },
      });
    });
  }
  qr(cafeId: string, id: string, issue: boolean) {
    return this.repo.edit(cafeId, (tx) =>
      tx.cafeTable.update({
        where: { id, cafeId, isActive: true },
        data: { token: issue ? randomBytes(32).toString('hex') : null },
        select: { token: true },
      }),
    );
  }
  async publicMenu(token: string): Promise<PublicMenu> {
    if (!/^[a-f0-9]{64}$/.test(token)) throw new NotFoundException();
    const table = await this.repo.db.cafeTable.findFirst({
      where: { token, isActive: true, cafe: { isActive: true, deletedAt: null } },
      select: { cafeId: true },
    });
    if (!table) throw new NotFoundException();
    return this.preview(table.cafeId);
  }
  async preview(cafeId: string): Promise<PublicMenu> {
    const cafe = await this.repo.db.cafe.findFirstOrThrow({
      where: { id: cafeId, isActive: true, deletedAt: null },
      select: { name: true },
    });
    const categories = await this.repo.db.category.findMany({
      where: { cafeId, visible: true, archived: false },
      orderBy: ordered,
      include: {
        products: {
          where: { ...selling, cafeId },
          include: details,
          orderBy: [{ featured: 'desc' }, ...ordered],
        },
      },
    });
    const option = (o: { name: string; price: { toString(): string } }) => ({
      name: o.name,
      price: o.price.toString(),
    });
    // Explicit allowlist: never spread a private database row into a QR response.
    return {
      cafe: cafe.name,
      categories: categories.map(({ name, english, imageUrl, description, compact, products }) => ({
        name,
        english,
        imageUrl,
        description,
        compact,
        products: products
          .filter((p) => !p.variants.length || p.variants.some((v) => v.isAvailable))
          .map((p) => ({
            name: p.name,
            description: p.description,
            imageUrl: p.imageUrl,
            gallery: p.gallery,
            featured: p.featured,
            basePrice: p.basePrice.toString(),
            currency: p.currency,
            variants: p.variants.filter((v) => v.isAvailable).map(option),
            groups: p.links
              .map((l) => l.group)
              .filter((g) => g.isAvailable)
              .map((g) => ({
                name: g.name,
                min: g.min,
                max: g.max,
                options: g.options.filter((o) => o.isAvailable).map(option),
              })),
          })),
      })),
    };
  }
}
