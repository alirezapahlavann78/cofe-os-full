import 'reflect-metadata';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { describe, it, expect } from 'vitest';
import { priceLine } from '../../src/orders/services/checkout';
const option = { id: 'o', isAvailable: true, name: 'milk', price: new Decimal('0.10') };
const group = { name: 'add', isAvailable: true, min: 0, max: 1, currency: 'USD', options: [option] };
const p = {
  name: 'tea',
  id: 'p',
  basePrice: new Decimal('0.20'),
  currency: 'USD',
  variants: [],
  links: [{ group }],
} as unknown as Parameters<typeof priceLine>[0];
const line = { productId: 'p', quantity: 3, note: '', optionIds: ['o'], expectedPrice: '0.30' };
describe('authoritative checkout', () => {
  it('rejects mismatched prices and currencies', () => {
    expect(() => priceLine(p, { ...line, expectedPrice: '0.20' }, 'USD')).toThrow(ConflictException);
    expect(() => priceLine(p, line, 'IRT')).toThrow(BadRequestException);
  });
  it('freezes decimal snapshots independently of menu records', () => {
    const item = priceLine(p, line, 'USD');
    expect(item.subtotal).toBe('0.90');
    expect(item.modifiersSnapshot).toEqual([{ id: 'o', price: '0.1', name: 'milk', group: 'add' }]);
  });
  it('rejects duplicated, extra or unavailable choices', () => {
    for (const optionIds of [['o', 'o'], ['foreign']])
      expect(() => priceLine(p, { ...line, optionIds }, 'USD')).toThrow(BadRequestException);
    const inactive = {
      ...p,
      links: p.links.map((l) => ({ ...l, group: { ...l.group, isAvailable: false } })),
    };
    expect(() => priceLine(inactive, line, 'USD')).toThrow(BadRequestException);
  });
});
