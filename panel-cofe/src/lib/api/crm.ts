'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError } from './client';

const errors: Record<string, string> = {
  CUSTOMER_NOT_FOUND: 'مشتری پیدا نشد یا متعلق به این کافه نیست.',
  CUSTOMER_PHONE_EXISTS: 'مشتری دیگری با همین شماره تلفن در این کافه ثبت شده است.',
  SEGMENT_NOT_FOUND: 'سگمنت پیدا نشد.',
  TIER_NOT_FOUND: 'سطح عضویت پیدا نشد.',
  REWARD_NOT_FOUND: 'جایزه پیدا نشد.',
  REDEMPTION_NOT_FOUND: 'سوابق صرف پیدا نشد.',
  POINTS_INSUFFICIENT: 'امتیاز کافی موجود نیست.',
  POINTS_INVALID: 'مقدار امتیاز باید غیرصفر باشد.',
  REWARD_INACTIVE: 'این جایزه غیرفعال است.',
  REWARD_EXPIRED: 'مهلت این جایزه تمام شده است.',
  REWARD_OUT_OF_STOCK: 'موجودی این جایزه تمام شده است.',
  SEGMENT_INVALID: 'شرط سگمنت معتبر نیست.',
  SEGMENT_TOO_DEEP: 'شرط سگمنت بیش از حد تو در تو است.',
  ACCOUNT_NOT_READY: 'حساب وفاداری مشتری آماده نیست؛ دوباره تلاش کنید.',
  CUSTOMER_INACTIVE: 'مشتری غیرفعال است.',
  REQUEST_REUSED: 'شناسه درخواست قبلاً با اطلاعات دیگر ثبت شده است.',
  BRANCH_FORBIDDEN: 'به این شعبه دسترسی ندارید.',
  BRANCH_NOT_FOUND: 'شعبه پیدا نشد.',
  FORBIDDEN: 'برای این عملیات دسترسی لازم را ندارید.',
  // order-history / checkout attribution
  CUSTOMER_INVALID: 'مشتری انتخاب‌شده معتبر نیست.',
  ORDER_NOT_FOUND: 'سفارش پیدا نشد یا حذف شده است.',
};

export function crmError(error: unknown): string {
  if (error instanceof ApiError) {
    const body = error.body as { code?: string; message?: string } | undefined;
    const code = body?.code;
    if (code && errors[code]) return errors[code];
    if (error.status === 403) return 'برای این عملیات دسترسی لازم را ندارید.';
    if (error.status === 404) return 'مورد درخواستی پیدا نشد یا به آن دسترسی ندارید.';
    if (error.status === 409) return 'وضعیت داده تغییر کرده است؛ صفحه را به‌روز کنید.';
    if (error.status === 400) return 'ورودی‌ها را بررسی کنید.';
  }
  return 'درخواست CRM انجام نشد. اتصال و اطلاعات را بررسی کنید.';
}

/** CRM reads share one query key so every write refreshes customers, loyalty and analytics. */
export function useCrm<T>(path: string | null, interval?: number) {
  return useQuery({
    queryKey: ['crm', path],
    queryFn: () => apiRequest<T>('/api/v1/' + path),
    enabled: !!path,
    refetchInterval: interval,
  });
}

export { requestId, query } from './finance';

export function useCrmWrite<T = unknown>() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body, method = 'POST' }: { path: string; body?: unknown; method?: string }) =>
      apiRequest<T>('/api/v1/' + path, { method, ...(body !== undefined && { body: JSON.stringify(body) }) }),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['crm'] });
      // Customer attribution and points hooks also touch finance/order views.
      void cache.invalidateQueries({ queryKey: ['finance'] });
      void cache.invalidateQueries({ queryKey: ['operations'] });
    },
    retry: false,
  });
}
