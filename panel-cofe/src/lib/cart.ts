import type { CartLine, Product } from '@cafe/contracts';
export type Line = CartLine & { name: string; currency: string; description: string };
export function cents(value: string) {
  const [whole, part = ''] = value.split('.');
  return BigInt(whole) * 100n + BigInt(part.padEnd(2, '0'));
}
export function decimal(n: bigint) {
  return `${n / 100n}.${String(n % 100n).padStart(2, '0')}`;
}
export function total(lines: CartLine[]) {
  return decimal(lines.reduce((n, l) => n + cents(l.expectedPrice) * BigInt(l.quantity), 0n));
}
export function configure(
  p: Product,
  variantId: string,
  optionIds: string[],
  quantity: number,
  note: string,
): Line | null {
  const variant = p.variants.find((v) => v.id === variantId && v.isAvailable);
  if ((p.variants.length && !variant) || !p.currency || !p.isActive || !p.isAvailable || p.deletedAt)
    return null;
  let price = cents(variant?.price ?? p.basePrice);
  const options = [];
  for (const { group: g } of p.links) {
    if (!g.isAvailable) continue;
    const picks = g.options.filter((o) => o.isAvailable && optionIds.includes(o.id));
    if (picks.length < g.min || picks.length > g.max) return null;
    for (const o of picks) {
      price += cents(o.price);
      options.push(o);
    }
  }
  return {
    productId: p.id,
    variantId: variant?.id,
    optionIds: options.map((o) => o.id),
    quantity,
    note,
    expectedPrice: decimal(price),
    name: p.name,
    currency: p.currency,
    description: [variant?.name, ...options.map((o) => o.name)].filter(Boolean).join('، '),
  };
}
