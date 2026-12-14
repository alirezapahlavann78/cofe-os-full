import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError } from './client';
import type { Product } from '@cafe/contracts';
export interface Products {
  data: Product[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}
export function useRead<T>(path: string, enabled = true, interval?: number) {
  return useQuery({
    queryKey: ['operations', path],
    queryFn: () => apiRequest<T>('/api/v1/' + path),
    enabled,
    refetchInterval: interval,
  });
}
export function useWrite<T = { id: string }>() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body, method = 'POST' }: { path: string; body: unknown; method?: string }) =>
      apiRequest<T>('/api/v1/' + path, { method, body: JSON.stringify(body) }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['operations'] }),
    retry: false,
  });
}
export function message(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 409) return 'نام یا کد تکراری است یا وضعیت تغییر کرده است. اطلاعات را بررسی کنید.';
    if (error.status === 400) return 'ورودی‌ها، واحد پول و تعداد انتخاب‌ها را بررسی کنید.';
    if (error.status === 403) return 'دسترسی لازم را ندارید.';
  }
  return 'ذخیره انجام نشد. اتصال و اطلاعات را بررسی کنید.';
}
