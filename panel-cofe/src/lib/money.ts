import { toFa } from './i18n';

/** Format decimal strings without converting monetary amounts through binary floats. */
export function formatMoney(value: string, currency: string) {
  const [units, fraction] = value.split('.');
  const digits = units.replace(/\B(?=(\d{3})+(?!\d))/g, '٬') + (fraction ? '٫' + fraction : '');
  const label = currency === 'IRT' ? 'تومان' : currency === 'IRR' ? 'ریال' : currency;
  return `${toFa(digits)} ${label}`;
}
