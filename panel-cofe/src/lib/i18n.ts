import { OPERATIONS_ZONE } from '@cafe/contracts/orders';
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toFa(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

export function formatToman(value: number | string): string {
  const num =
    typeof value === 'number' ? value : Number.parseInt(String(value).replace(/[^0-9.\-]/g, ''), 10) || 0;
  return `${toFa(num.toLocaleString('en-US'))} تومان`;
}

export const formatPrice = formatToman;

export function formatDateFa(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  const fmt = new Intl.DateTimeFormat('fa-IR', {
    timeZone: OPERATIONS_ZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return toFa(fmt.format(d));
}

export function formatTimeFa(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  const fmt = new Intl.DateTimeFormat('fa-IR', {
    timeZone: OPERATIONS_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
  return toFa(fmt.format(d));
}

export const RTL_DIR = 'rtl' as const;
export const LTR_DIR = 'ltr' as const;
