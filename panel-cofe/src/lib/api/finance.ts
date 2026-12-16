'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, apiText, ApiError } from './client';

const errors: Record<string, string> = {
  OVERPAYMENT: 'مبلغ پرداخت از باقی‌مانده سفارش بیشتر است؛ پرداخت اضافه ثبت نمی‌شود.',
  OVERPAY: 'مبلغ پرداخت از باقی‌مانده سفارش بیشتر است.',
  AMOUNT_INVALID: 'مبلغ واردشده معتبر نیست.',
  SESSION_REQUIRED: 'برای پرداخت نقدی باید شیفت صندوق باز انتخاب شود.',
  SESSION_NOT_OPEN: 'شیفت صندوق انتخاب‌شده باز نیست.',
  SESSION_EXISTS: 'این صندوق هم‌اکنون یک شیفت باز دارد.',
  SESSION_NOT_FOUND: 'شیفت صندوق پیدا نشد.',
  REGISTER_EXISTS: 'صندوقی با این نام در این شعبه ثبت شده است.',
  REGISTER_INACTIVE: 'صندوق غیرفعال است و نمی‌توان شیفت باز کرد.',
  REGISTER_OPEN_SESSION: 'صندوق یک شیفت باز دارد؛ ابتدا شیفت را ببندید.',
  REGISTER_NOT_OWN: 'فقط به شیفتی که خودتان باز کرده‌اید می‌توانید اصلاحیه دستی ثبت کنید.',
  REFUND_EXCEEDS: 'مبلغ استرداد از قابل استردای بیشتر است.',
  REFUND_STATUS: 'وضعیت فعلی این استرداد اجازه این عملیات را نمی‌دهد.',
  PAYMENT_NOT_REFUNDABLE: 'این پرداخت در وضعیت قابل استرداد نیست.',
  PAYMENT_NOT_FOUND: 'پرداخت پیدا نشد.',
  REFUND_NOT_FOUND: 'استرداد پیدا نشد.',
  ORDER_NOT_FOUND: 'سفارش پیدا نشد یا حذف شده است.',
  EXPENSE_NOT_PENDING: 'فقط هزینه‌های در انتظار تأیید قابل ویرایش هستند.',
  EXPENSE_STATUS: 'وضعیت فعلی این هزینه اجازه این عملیات را نمی‌دهد.',
  EXPENSE_PENDING: 'هزینه در انتظار تأیید است؛ ابتدا تأیید یا رد شود.',
  EXPENSE_NOT_FOUND: 'هزینه پیدا نشد.',
  CATEGORY_UNKNOWN: 'دسته هزینه در تنظیمات مالی تعریف نشده است.',
  CLOSING_NOTE_REQUIRED: 'مغایرت شمارش با سیستم دارد؛ یادداشت بستن شیفت الزامی است.',
  DIRECTION_REQUIRED: 'برای اصلاحیه، جهت (واریز/برداشت) را انتخاب کنید.',
  NOTE_REQUIRED: 'برای اصلاحیه صندوق یادداشت الزامی است.',
  RECONCILIATION_STATUS: 'فقط مغایرت‌های باز قابل تسویه هستند.',
  RECONCILIATION_NOT_FOUND: 'سند مغایرت‌گیری پیدا نشد.',
  RANGE_REQUIRED: 'برای گزارش دلخواه، تاریخ شروع و پایان لازم است.',
  RANGE_INVALID: 'تاریخ شروع باید قبل از تاریخ پایان باشد.',
  REPORT_KIND_INVALID: 'نوع گزارش معتبر نیست.',
  STATUS_INVALID: 'وضعیت فیلتر معتبر نیست.',
  BRANCH_REQUIRED: 'این سفارش شعبه ندارد؛ شعبه پرداخت را مشخص کنید.',
  BRANCH_MISMATCH: 'شعبه انتخابی با شعبه سفارش یکی نیست.',
  BRANCH_FORBIDDEN: 'به این شعبه دسترسی ندارید.',
  BRANCH_NOT_FOUND: 'شعبه پیدا نشد.',
  REQUEST_REUSED: 'شناسه درخواست قبلاً با اطلاعات دیگر ثبت شده است.',
  DATE_INVALID: 'تاریخ واردشده معتبر نیست.',
  CATEGORIES_REQUIRED: 'دست‌های هزینه نمی‌توانند خالی باشند.',
  FORBIDDEN: 'برای این عملیات دسترسی لازم را ندارید.',
};

export function financeError(error: unknown): string {
  if (error instanceof ApiError) {
    const body = error.body as { code?: string; message?: string } | undefined;
    const code = body?.code;
    if (code && errors[code]) return errors[code];
    if (error.status === 403) return 'برای این عملیات دسترسی لازم را ندارید.';
    if (error.status === 404) return 'مورد درخواستی پیدا نشد یا به آن دسترسی ندارید.';
    if (error.status === 409) return 'وضعیت داده تغییر کرده است؛ صفحه را به‌روز کنید.';
    if (error.status === 400) return 'ورودی‌ها را بررسی کنید.';
  }
  return 'درخواست مالی انجام نشد. اتصال و اطلاعات را بررسی کنید.';
}

/** Finance reads share one query key so every money write refreshes the whole section. */
export function useFinance<T>(path: string | null, interval?: number) {
  return useQuery({
    queryKey: ['finance', path],
    queryFn: () => apiRequest<T>('/api/v1/' + path),
    enabled: !!path,
    refetchInterval: interval,
  });
}

/** UUID for idempotent finance writes (backend Requested DTO). */
export function requestId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });
}

export function useFinanceWrite<T = unknown>() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body, method = 'POST' }: { path: string; body?: unknown; method?: string }) =>
      apiRequest<T>('/api/v1/' + path, { method, ...(body !== undefined && { body: JSON.stringify(body) }) }),
    // Money records also change order payment state and dashboard KPIs — invalidate broadly.
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['finance'] });
      void cache.invalidateQueries({ queryKey: ['operations'] });
    },
    retry: false,
  });
}

/** Query string helper (same shape as the inventory one). */
export function query(params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') search.set(k, String(v));
  const s = search.toString();
  return s ? '?' + s : '';
}

/** Client-side CSV download for the backend export endpoints (data-URL fallback for jsdom). */
export async function downloadCsv(path: string, filename: string) {
  const text = await apiText('/api/v1/' + path);
  const href =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
      : 'data:text/csv;charset=utf-8,' + encodeURIComponent(text);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.click();
  if (href.startsWith('blob:')) URL.revokeObjectURL(href);
}
