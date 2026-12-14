import { toFa } from './i18n';

/** Format decimal strings without converting monetary amounts through binary floats. */
export function formatMoney(value: string, currency: string) {
  const [units, fraction] = value.split('.');
  const digits = units.replace(/\B(?=(\d{3})+(?!\d))/g, '٬') + (fraction ? '٫' + fraction : '');
  const label = currency === 'IRT' ? 'تومان' : currency === 'IRR' ? 'ریال' : currency;
  return `${toFa(digits)} ${label}`;
}

/** Decimal-safe display multiplication for quantity × unit cost (4+4 decimals, rounded half-up to 2). */
export function multiplyDecimal(a: string, b: string): string {
  const parse = (v: string) => {
    const [whole = '0', frac = ''] = (v || '0').split('.');
    return { int: BigInt((whole || '0') + frac.padEnd(4, '0').slice(0, 4)), scale: 4 };
  };
  const x = parse(a), y = parse(b);
  const product = x.int * y.int; // scaled by 10^8
  const whole = product / 100_000_000n;
  const rem = product % 100_000_000n;
  const cents = (rem + 500_000n) / 1_000_000n; // round to 2 decimals
  const carried = whole + cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, '0').replace(/0+$/, '');
  return frac ? `${carried}.${frac}` : `${carried}`;
}
