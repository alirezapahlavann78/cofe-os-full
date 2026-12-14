'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronDown, Store, X } from 'lucide-react';
import { inventoryUnits, inventoryTabs, type InventoryUnit } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { LoadingSkeleton, ErrorState, EmptyState } from '@/components/orders/OrderViews';
import { inventoryError, useBranch } from '@/lib/api/inventory';
import { toFa } from '@/lib/i18n';

export function Tabs() {
  const path = usePathname();
  const { manage } = useCafeRole();
  return (
    <nav className="menu-tabs" aria-label="بخش‌های انبار">
      {inventoryTabs.map(([url, label]) => (
        <Link key={url} aria-current={path === '/inventory' + url ? 'page' : undefined} href={'/inventory' + url}>
          {label}
        </Link>
      ))}
      {manage && (
        <Link aria-current={path === '/inventory/settings' ? 'page' : undefined} href="/inventory/settings">
          تنظیمات و شعب
        </Link>
      )}
    </nav>
  );
}
export function Load({ query }: { query: { isError: boolean; refetch: () => unknown; isPending?: boolean } }) {
  return query.isError ? <ErrorState retry={() => query.refetch()} /> : <LoadingSkeleton />;
}
export function Alert({ children }: { children: ReactNode }) {
  return (
    <p className="c-error" role="alert">
      {children}
    </p>
  );
}
export function WriteError({ error }: { error: unknown }) {
  return error ? <Alert>{inventoryError(error)}</Alert> : null;
}
export function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog className="c-dialog" ref={ref} aria-label={title} onCancel={close} onClose={close}>
      <div className="c-row spread">
        <h2>{title}</h2>
        <button type="button" aria-label="بستن" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function UnitSelect({ name = 'unit', value, baseUnit }: { name?: string; value?: string; baseUnit?: InventoryUnit }) {
  const list = baseUnit === 'KG' || baseUnit === 'G' ? (['G', 'KG'] as InventoryUnit[]) : baseUnit === 'L' || baseUnit === 'ML' ? (['ML', 'L'] as InventoryUnit[]) : baseUnit ? ([baseUnit] as InventoryUnit[]) : (Object.keys(inventoryUnits) as InventoryUnit[]);
  return (
    <label>
      واحد
      <select name={name} defaultValue={value ?? baseUnit ?? 'G'}>
        {list.map((u) => (
          <option key={u} value={u}>
            {inventoryUnits[u]}
          </option>
        ))}
      </select>
    </label>
  );
}
export function BaseUnitSelect({ value }: { value?: InventoryUnit }) {
  return (
    <label>
      واحد پایه
      <select name="baseUnit" defaultValue={value ?? 'G'}>
        {(Object.keys(inventoryUnits) as InventoryUnit[]).map((u) => (
          <option key={u} value={u}>
            {inventoryUnits[u]}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Qty({ value, unit }: { value: string; unit?: InventoryUnit }) {
  return (
    <bdi dir="ltr">
      {toFa(value)} {unit ? inventoryUnits[unit] : ''}
    </bdi>
  );
}
export function BranchPicker() {
  const { identity } = useCafeRole();
  const { branches, branch, choose } = useBranch(identity);
  if (!branches.length) return null;
  return (
    <label className="branch-picker">
      <Store size={16} />
      <span className="sr-only">شعبه فعال</span>
      <select aria-label="شعبه فعال" value={branch?.id ?? ''} onChange={(e) => choose(e.target.value)}>
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      <ChevronDown size={14} />
    </label>
  );
}
export function NoBranches() {
  const { manage } = useCafeRole();
  return (
    <EmptyState title="هنوز شعبه‌ای ثبت نشده است">
      {manage ? (
        <Link className="op-btn primary" href="/inventory/settings">
          ثبت اولین شعبه
        </Link>
      ) : (
        <span>برای شروع انبار، مدیر کافه باید شعبه ثبت کند.</span>
      )}
    </EmptyState>
  );
}
export function StatusPill({ status }: { status: string }) {
  const tone = ['ok', 'RECEIVED', 'APPROVED', 'CLOSED', 'fresh'].includes(status)
    ? 'free'
    : ['out', 'expired', 'CRITICAL', 'CANCELLED', 'REJECTED'].includes(status)
      ? 'off'
      : '';
  return <span className={`pill ${tone}`}>{status}</span>;
}
export function Pager({ meta, onPage }: { meta: { page: number; totalPages: number; total: number }; onPage: (page: number) => void }) {
  if (meta.totalPages <= 1) return null;
  return (
    <div className="pagination">
      <button className="op-btn" aria-label="صفحه قبل" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
        قبلی
      </button>
      <span>
        صفحه {toFa(meta.page)} از {toFa(meta.totalPages)} · {toFa(meta.total)} مورد
      </span>
      <button className="op-btn" aria-label="صفحه بعد" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>
        بعدی
      </button>
    </div>
  );
}
export function toNum(form: FormData, key: string, fallback = 0) {
  const value = Number(String(form.get(key) ?? '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))));
  return Number.isFinite(value) ? value : fallback;
}
export function field(form: FormData, key: string) {
  return String(form.get(key) ?? '').trim();
}
