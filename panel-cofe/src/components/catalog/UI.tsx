'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { Coffee, X } from 'lucide-react';
import { useCafeRole } from '@/components/auth/SessionGate';
import { LoadingSkeleton, ErrorState } from '@/components/orders/OrderViews';
import { message } from '@/lib/api/catalog';
export function Tabs() {
  const path = usePathname();
  const { manage } = useCafeRole();
  return (
    <nav className="menu-tabs" aria-label="مدیریت منو">
      {[
        ['', 'پیش‌نمایش'],
        ['/categories', 'دسته‌بندی‌ها'],
        ['/products', 'محصولات'],
        ['/settings', 'تنظیمات و افزودنی‌ها'],
      ].map(
        ([url, text]) =>
          (manage || !url) && (
            <Link key={url} aria-current={path === '/menu' + url ? 'page' : undefined} href={'/menu' + url}>
              {text}
            </Link>
          ),
      )}
      {manage && <Link href="/tables">کد QR میزها</Link>}
    </nav>
  );
}
export function Load({ query }: { query: { isError: boolean; refetch: () => unknown } }) {
  return query.isError ? <ErrorState retry={() => query.refetch()} /> : <LoadingSkeleton />;
}
export function Photo({ src }: { src?: string | null }) {
  return (
    <span className="c-photo">
      {src ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Coffee size={28} />}
    </span>
  );
}
export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog className="c-dialog" ref={ref} aria-label={title} onCancel={close}>
      <div className="c-row spread">
        <h2>{title}</h2>
        <button aria-label="بستن" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export type FieldType = 'text' | 'number' | 'price' | 'url' | 'checkbox' | 'textarea';
export function Field({
  name,
  label,
  value,
  type = 'text',
  required = false,
  max = 100,
  min = 0,
}: {
  name: string;
  label: string;
  value?: string | number | boolean | null;
  type?: FieldType;
  required?: boolean;
  max?: number;
  min?: number;
}) {
  const props = { name, required, defaultValue: String(value ?? ''), maxLength: max };
  return (
    <label className={type === 'checkbox' ? 'check' : ''}>
      {label}
      {type === 'textarea' ? (
        <textarea {...props} />
      ) : type === 'checkbox' ? (
        <input name={name} type="checkbox" defaultChecked={!!value} />
      ) : type === 'price' ? (
        <input
          {...props}
          dir="ltr"
          inputMode="decimal"
          required
          pattern="[0-9]{1,8}([.][0-9]{1,2})?"
          title="عدد انگلیسی با حداکثر دو رقم اعشار"
        />
      ) : type === 'number' ? (
        <input
          name={name}
          type="number"
          required
          min={min}
          max={max === 100 ? 99999 : max}
          defaultValue={Number(value ?? 0)}
        />
      ) : (
        <input {...props} type={type} pattern={type === 'url' ? 'https://.+' : undefined} />
      )}
    </label>
  );
}
export const text = (f: FormData, key: string) => String(f.get(key) ?? '').trim();
export const named = (f: FormData) => ({ name: text(f, 'name'), sortOrder: Number(f.get('sortOrder')) });
export function Currency({ value }: { value?: string | null }) {
  return (
    <label>
      واحد پول
      <select name="currency" defaultValue={value || 'IRT'}>
        <option value="IRT">تومان</option>
        <option value="IRR">ریال</option>
        <option value="USD">USD</option>
        {value && !['IRT', 'IRR', 'USD'].includes(value) && <option>{value}</option>}
      </select>
    </label>
  );
}
export function Save({
  write,
  label = 'ذخیره',
}: {
  write: { isPending: boolean; error: unknown };
  label?: string;
}) {
  return (
    <>
      {!!write.error && (
        <p className="c-error" role="alert">
          {message(write.error)}
        </p>
      )}
      <button type="submit" className="op-btn primary" disabled={write.isPending}>
        {write.isPending ? 'در حال ذخیره…' : label}
      </button>
    </>
  );
}
