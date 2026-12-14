import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Product } from '@cafe/contracts';
import { configure, total } from '@/lib/cart';
import { Preview } from '@/components/catalog/Preview';
const choice = { name: 'بزرگ', id: 'v', price: '0.20', sortOrder: 1, sku: null, isAvailable: true };
const group = {
  name: 'شیر',
  id: 'g',
  currency: 'IRT',
  min: 1,
  max: 1,
  isAvailable: true,
  sortOrder: 0,
  options: [
    { ...choice, name: 'جو', price: '0.10', id: 'o' },
    { ...choice, name: 'بادام', id: 'extra' },
  ],
};
const product: Product = {
  id: 'p',
  name: 'لاته',
  isActive: true,
  isAvailable: true,
  categoryId: 'c',
  sku: null,
  description: null,
  deletedAt: null,
  basePrice: '5',
  currency: 'IRT',
  featured: false,
  preparationTime: 10,
  imageUrl: null,
  gallery: [],
  tags: [],
  sortOrder: 0,
  variants: [choice],
  links: [{ group }],
};
afterEach(cleanup);
describe('POS preview', () => {
  it('replaces the base price and multiplies the exact minor units', () => {
    const line = configure(product, 'v', ['o'], 3, 'کم شیرین')!;
    expect(line.expectedPrice).toBe('0.30');
    expect(total([line, line])).toBe('1.80');
    expect(line.description).toBe('بزرگ، جو');
  });
  it('requires a valid variant and honors group counts', () => {
    expect(configure(product, '', ['o'], 1, '')).toBeNull();
    expect(configure(product, 'v', [], 1, '')).toBeNull();
    expect(configure(product, 'v', ['o', 'extra'], 1, '')).toBeNull();
  });
  it('does not offer inactive or archived products', () => {
    expect(configure({ ...product, isActive: false }, 'v', ['o'], 1, '')).toBeNull();
    expect(configure({ ...product, deletedAt: '2026-01-01' }, 'v', ['o'], 1, '')).toBeNull();
  });
  it('renders a read-only public menu without action controls', () => {
    render(
      <Preview
        menu={{
          cafe: 'هنر',
          categories: [
            {
              name: 'قهوه',
              english: 'Coffee',
              imageUrl: '',
              description: '',
              compact: false,
              products: [{ ...product, currency: 'IRT', groups: [group] }],
            },
          ],
        }}
      />,
    );
    expect(screen.getByText('لاته')).toBeTruthy();
    expect(screen.getByText('بزرگ')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
