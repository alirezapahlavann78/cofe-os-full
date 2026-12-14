'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError } from './client';

const errors: Record<string, string> = {
  QUANTITY_INVALID: 'مقدار واردشده معتبر نیست.',
  UNITS_INCOMPATIBLE: 'واحد انتخابی با واحد پایه این ماده سازگار نیست.',
  UNIT_LOCKED: 'واحد پایه پس از ثبت گردش یا دستور پخت قابل تغییر نیست.',
  NEGATIVE_STOCK: 'موجودی کافی نیست و سیاست موجودی منفی اجازه نمی‌دهد.',
  BRANCH_FORBIDDEN: 'به این شعبه دسترسی ندارید.',
  BRANCH_INVALID: 'شعبه انتخاب‌شده معتبر نیست.',
  INGREDIENT_INVALID: 'ماده اولیه انتخاب‌شده معتبر یا فعال نیست.',
  SUPPLIER_INVALID: 'تأمین‌کننده انتخاب‌شده معتبر نیست.',
  CATEGORY_INVALID: 'دسته‌بندی انتخاب‌شده معتبر نیست.',
  PRODUCT_INVALID: 'محصول انتخاب‌شده معتبر نیست.',
  OVER_RECEIPT: 'مقدار دریافتی از مقدار باقی‌مانده سفارش بیشتر است.',
  LINE_COMPLETE: 'این ردیف قبلاً کامل دریافت شده است.',
  PO_STATUS: 'وضعیت فعلی سفارش اجازه این عملیات را نمی‌دهد.',
  PO_NOT_RECEIVABLE: 'این سفارش در وضعیت قابل دریافت نیست.',
  TRANSFER_STATUS: 'وضعیت فعلی انتقال اجازه این عملیات را نمی‌دهد.',
  SAME_BRANCH: 'شعبه مبدأ و مقصد نباید یکی باشند.',
  DUPLICATE: 'این مورد قبلاً ثبت شده است.',
  ALREADY_REVERSED: 'این سند قبلاً برگشت خورده است.',
  REVERSAL_TYPE: 'این نوع سند قابل برگشت نیست.',
  BATCH_INVALID: 'بچ انتخاب‌شده در این شعبه و ماده وجود ندارد.',
  BATCH_QUANTITY: 'بیشتر از باقی‌مانده بچ است.',
  NO_CHANGE: 'مقدار شمارش با موجودی فعلی برابر است.',
  REQUEST_REUSED: 'شناسه درخواست قبلاً با اطلاعات دیگر ثبت شده است.',
  INGREDIENT_ARCHIVED: 'این ماده اولیه بایگانی شده است.',
};
export function inventoryError(error: unknown): string {
  if (error instanceof ApiError) {
    const body = error.body as { code?: string; message?: string } | undefined;
    const code = body?.code;
    if (code && errors[code]) return errors[code];
    if (error.status === 403) return 'برای این عملیات دسترسی لازم را ندارید.';
    if (error.status === 404) return 'مورد درخواستی پیدا نشد یا به آن دسترسی ندارید.';
    if (error.status === 409) return 'وضعیت تغییر کرده یا موجودی کافی نیست. صفحه را به‌روز کنید.';
    if (error.status === 400) return 'ورودی‌ها را بررسی کنید.';
  }
  return 'درخواست انجام نشد. اتصال و اطلاعات را بررسی کنید.';
}
export function requestId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });
}
export function useInventory<T>(path: string | null, interval?: number) {
  return useQuery({
    queryKey: ['operations', 'inventory', path],
    queryFn: () => apiRequest<T>('/api/v1/' + path),
    enabled: !!path,
    refetchInterval: interval,
  });
}
export function useInventoryWrite<T = unknown>() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body, method = 'POST' }: { path: string; body?: unknown; method?: string }) =>
      apiRequest<T>('/api/v1/' + path, { method, ...(body !== undefined && { body: JSON.stringify(body) }) }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['operations'] }),
    retry: false,
  });
}
/** The active branch is a UI preference only; every request is re-authorized by the backend. */
const branchKey = 'inventory.branch';
export function useBranch(identity: string) {
  const list = useInventory<{ id: string; name: string; code: string; currency: string; address: string; phone: string; contactName: string; openingHours: string; isActive: boolean }[]>('inventory/branches');
  const key = branchKey + '.' + identity;
  const [selected, setSelected] = useState('');
  useEffect(() => {
    const refresh = () => setSelected(localStorage.getItem(key) ?? '');
    refresh();
    window.addEventListener('inventory:branch', refresh);
    return () => window.removeEventListener('inventory:branch', refresh);
  }, [key]);
  const branches = list.data ?? [];
  const branch = branches.find((b) => b.id === selected) ?? branches[0];
  const choose = (id: string) => {
    localStorage.setItem(key, id);
    setSelected(id);
    window.dispatchEvent(new Event('inventory:branch'));
  };
  return { branches, branch, choose, query: list };
}
export function branchParam(branch?: { id: string } | null) {
  return branch ? 'branchId=' + encodeURIComponent(branch.id) : '';
}
export function query(params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') search.set(k, String(v));
  const s = search.toString();
  return s ? '?' + s : '';
}
