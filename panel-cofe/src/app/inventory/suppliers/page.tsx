'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import type { Supplier } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, Dialog, WriteError, field } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite, query } from '@/lib/api/inventory';
import { toFa } from '@/lib/i18n';

export default function SuppliersPage() {
  const { manage } = useCafeRole();
  const [search, setSearch] = useState(''), [filter, setFilter] = useState('active'), [editing, setEditing] = useState<Supplier | null | undefined>(undefined);
  const list = useInventory<Supplier[]>('inventory/suppliers' + query({ search, filter }));
  const write = useInventoryWrite();
  return (
    <>
      <PageHeader title="تأمین‌کنندگان" subtitle="اطلاعات تماس، مواد تأمین‌شده و سابقه خرید — فقط در پنل داخلی">
        {manage && (
          <button className="op-btn primary" onClick={() => { write.reset(); setEditing(null); }}>
            <Plus size={17} /> تأمین‌کننده جدید
          </button>
        )}
      </PageHeader>
      <Tabs />
      <div className="inv-tools">
        <input aria-label="جستجو" placeholder="نام، کد یا رابط" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="وضعیت" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="active">فعال</option><option value="inactive">غیرفعال</option><option value="archived">بایگانی</option><option value="all">همه</option>
        </select>
      </div>
      {!list.isSuccess ? <Load query={list} /> : !list.data.length ? (
        <EmptyState title="تأمین‌کننده‌ای پیدا نشد">
          {manage && <button className="op-btn primary" onClick={() => { write.reset(); setEditing(null); }}>افزودن اولین تأمین‌کننده</button>}
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {list.data.map((s) => (
            <div key={s.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={'/inventory/suppliers/' + s.id}><strong>{s.name}</strong></Link>
                <small className="block">{s.code} · {s.contactName || 'بدون رابط'} · {s.phone || 'بدون تلفن'} · {toFa(s._count?.ingredients ?? 0)} ماده · {toFa(s._count?.purchaseOrders ?? 0)} سفارش خرید</small>
              </span>
              {s.archivedAt ? <span className="pill">بایگانی</span> : !s.isActive && <span className="pill">غیرفعال</span>}
              {manage && <button className="op-btn" onClick={() => { write.reset(); setEditing(s); }}>ویرایش</button>}
            </div>
          ))}
        </section>
      )}
      {editing !== undefined && manage && (
        <Dialog title={editing ? 'ویرایش تأمین‌کننده' : 'تأمین‌کننده جدید'} close={() => setEditing(undefined)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              write.mutate(
                {
                  path: editing ? 'inventory/suppliers/' + editing.id : 'inventory/suppliers', method: editing ? 'PUT' : 'POST',
                  body: {
                    name: field(f, 'name'), code: field(f, 'code'), contactName: field(f, 'contactName'), phone: field(f, 'phone'),
                    email: field(f, 'email'), address: field(f, 'address'), notes: field(f, 'notes'), isActive: f.has('isActive'),
                  },
                },
                { onSuccess: () => setEditing(undefined) },
              );
            }}
          >
            <label>نام<input name="name" required maxLength={100} defaultValue={editing?.name ?? ''} /></label>
            <label>کد<input name="code" required maxLength={30} dir="ltr" pattern="[A-Za-z0-9_\-]+" defaultValue={editing?.code ?? ''} /></label>
            <label>نام رابط<input name="contactName" maxLength={100} defaultValue={editing?.contactName ?? ''} /></label>
            <label>تلفن<input name="phone" maxLength={30} dir="ltr" defaultValue={editing?.phone ?? ''} /></label>
            <label>ایمیل<input name="email" type="email" maxLength={150} dir="ltr" defaultValue={editing?.email ?? ''} /></label>
            <label>نشانی<input name="address" maxLength={300} defaultValue={editing?.address ?? ''} /></label>
            <label className="check"><input type="checkbox" name="isActive" defaultChecked={editing ? editing.isActive : true} /> فعال</label>
            <label className="full">یادداشت<textarea name="notes" maxLength={1000} defaultValue={editing?.notes ?? ''} /></label>
            <WriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary" disabled={write.isPending}>{write.isPending ? 'در حال ذخیره…' : 'ذخیره'}</button>
              <button type="button" className="op-btn" onClick={() => setEditing(undefined)}>انصراف</button>
            </div>
            {editing && (
              <p className="full">
                <button type="button" className="op-btn" onClick={() => {
                  if (!confirm(editing.archivedAt ? 'تأمین‌کننده به فهرست فعالان برمی‌گردد. ادامه می‌دهید؟' : 'تأمین‌کننده بایگانی می‌شود و در سفارش خرید جدید پیشنهاد نمی‌شود. سابقه حفظ می‌شود. ادامه می‌دهید؟')) return;
                  write.mutate({ path: 'inventory/suppliers/' + editing.id + '/archive', method: 'PATCH', body: { archived: !editing.archivedAt } }, { onSuccess: () => setEditing(undefined) });
                }}>{editing.archivedAt ? 'بازگردانی' : 'بایگانی'}</button>
              </p>
            )}
          </form>
        </Dialog>
      )}
    </>
  );
}
