import type { Money } from '@cafe/contracts';
import { toFa, formatToman } from './i18n';

export { formatToman };

export type Minor = number;

export function toMinor(value: Money | number | string): Minor {
  if (typeof value === 'number') return Number.isInteger(value) ? value : Math.trunc(value);
  const cleaned = String(value).replace(/[^0-9.\-]/g, '');
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function add(a: Money | number, b: Money | number): Minor {
  return toMinor(a) + toMinor(b);
}

export function subtract(a: Money | number, b: Money | number): Minor {
  return toMinor(a) - toMinor(b);
}

export function multiply(value: Money | number, qty: number): Minor {
  const base = toMinor(value);
  return Math.imul(base, Math.trunc(qty));
}

export function sum(values: Array<Money | number>): Minor {
  let acc = 0;
  for (const v of values) acc += toMinor(v);
  return acc;
}

export function formatMoney(value: Money | number | string): string {
  const cents = toMinor(value);
  const grouped = cents.toLocaleString('en-US', { useGrouping: true });
  return `${toFa(grouped)} تومان`;
}

export function formatMoneyPlain(value: Money | number | string): string {
  return formatMoney(value).replace(/ تومان/i, '').trim();
}
