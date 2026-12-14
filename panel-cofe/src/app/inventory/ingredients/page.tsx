'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { inventoryUnits, type Ingredient, type IngredientCategory, type Paged } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, Dialog, WriteError, Pager } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite, query } from '@/lib/api/inventory';
import { toFa } from '@/lib/i18n';
import { field } from '@/components/inventory/UI';

export default function IngredientsPage() {
  const { manage } = useCafeRole();
  const [search, setSearch] = useState(''), [filter, setFilter] = useState('active'), [categoryId, setCategory] = useState(''), [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Ingredient | null | undefined>(undefined);
  const list = useInventory<Paged<Ingredient>>('inventory/ingredients' + query({ search, filter, categoryId, page, limit: 25 }));
  const categories = useInventory<IngredientCategory[]>('inventory/categories?filter=all');
  const suppliers = useInventory<Paged<{ id: string; name: string }>>('inventory/suppliers?filter=all');
  const write = useInventoryWrite();
  const open = (item: Ingredient | null) => { write.reset(); setEditing(item); };
  return (
    <>
      <PageHeader title="مواد اولیه" subtitle="تعریف مواد، واحد پایه، حداقل موجودی و تأمین‌کننده پیش‌فرض">
        {manage && (
          <button className="op-btn primary" onClick={() => open(null)}>
            <Plus size={17} /> ماده جدید
          </button>
        )}
      </PageHeader>
      <Tabs />
      <div className="inv-tools">
        <input aria-label="جستجو" placeholder="نام، کد یا عنوان انگلیسی" value={search} maxLength={100} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select aria-label="وضعیت" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
          <option value="active">فعال</option>
          <option value="inactive">غیرفعال</option>
          <option value="archived">بایگانی‌شده</option>
          <option value="all">همه</option>
        </select>
        <select aria-label="دسته‌بندی" value={categoryId} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
          <option value="">همه دسته‌ها</option>
          {(categories.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      {!list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.data.length ? (
        <EmptyState title="ماده اولیه‌ای پیدا نشد">
          {manage && <button className="op-btn primary" onClick={() => open(null)}>افزودن اولین ماده</button>}
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {list.data.data.map((i) => (
            <div key={i.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={'/inventory/ingredients/' + i.id}><strong>{i.name}</strong></Link>
                <small className="block">{i.code} · {inventoryUnits[i.baseUnit]} · {i.category?.name ?? 'بدون دسته'}</small>
              </span>
              <span className="pill">حداقل {toFa(i.minStock)}</span>
              {i.archivedAt ? <span className="pill">بایگانی</span> : !i.isActive && <span className="pill">غیرفعال</span>}
              {manage && <button className="op-btn" onClick={() => open(i)}>ویرایش</button>}
            </div>
          ))}
        </section>
      )}
      <Pager meta={list.data?.meta ?? { page: 1, totalPages: 1, total: 0 }} onPage={setPage} />
      {editing !== undefined && (
        <Dialog title={editing ? 'ویرایش ماده اولیه' : 'ماده اولیه جدید'} close={() => setEditing(undefined)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!editing && !manage) return;
              const f = new FormData(e.currentTarget);
              const body = {
                name: field(f, 'name'), english: field(f, 'english'), code: field(f, 'code'), description: field(f, 'description'),
                baseUnit: field(f, 'baseUnit'), imageUrl: field(f, 'imageUrl'), categoryId: field(f, 'categoryId'),
                isActive: f.has('isActive'), minStock: field(f, 'minStock') || '0', preferredStock: field(f, 'preferredStock') || '0',
                defaultSupplierId: field(f, 'defaultSupplierId') || null, notes: field(f, 'notes'),
              };
              write.mutate(
                { path: editing ? 'inventory/ingredients/' + editing.id : 'inventory/ingredients', method: editing ? 'PUT' : 'POST', body },
                { onSuccess: () => setEditing(undefined) },
              );
            }}
          >
            <label>نام ماده<input name="name" required maxLength={100} defaultValue={editing?.name ?? ''} /></label>
            <label>عنوان انگلیسی<input name="english" maxLength={100} dir="ltr" defaultValue={editing?.english ?? ''} /></label>
            <label>کد یکتا<input name="code" required maxLength={50} dir="ltr" pattern="[A-Za-z0-9_.\-]+" defaultValue={editing?.code ?? ''} /></label>
            <label>دسته‌بندی<select name="categoryId" required defaultValue={editing?.categoryId ?? categories.data?.[0]?.id ?? ''}>{(categories.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>واحد پایه<select name="baseUnit" defaultValue={editing?.baseUnit ?? 'G'}>{(Object.keys(inventoryUnits) as (keyof typeof inventoryUnits)[]).map((u) => <option key={u} value={u}>{inventoryUnits[u]}</option>)}</select></label>
            <label>حداقل موجودی (واحد پایه)<input name="minStock" dir="ltr" inputMode="decimal" pattern="[0-9]{1,12}([.][0-9]{1,4})?" defaultValue={editing?.minStock ?? '0'} /></label>
            <label>موجودی مطلوب<input name="preferredStock" dir="ltr" inputMode="decimal" pattern="[0-9]{1,12}([.][0-9]{1,4})?" defaultValue={editing?.preferredStock ?? '0'} /></label>
            <label>تأمین‌کننده پیش‌فرض<select name="defaultSupplierId" defaultValue={editing?.defaultSupplierId ?? ''}><option value="">بدون تأمین‌کننده</option>{(suppliers.data?.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label>نشانی تصویر (اختیاری)<input name="imageUrl" type="url" maxLength={1000} dir="ltr" defaultValue={editing?.imageUrl ?? ''} /></label>
            <label className="check"><input type="checkbox" name="isActive" defaultChecked={editing ? editing.isActive : true} /> فعال</label>
            <label className="full">توضیحات<textarea name="description" maxLength={1000} defaultValue={editing?.description ?? ''} /></label>
            <label className="full">یادداشت داخلی<textarea name="notes" maxLength={1000} defaultValue={editing?.notes ?? ''} /></label>
            <WriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary" disabled={write.isPending}>{write.isPending ? 'در حال ذخیره…' : 'ذخیره'}</button>
              <button type="button" className="op-btn" onClick={() => setEditing(undefined)}>انصراف</button>
            </div>
            {editing && (
              <p className="full">
                <button
                  type="button"
                  className="op-btn"
                  onClick={() => {
                    if (!confirm(editing.archivedAt ? 'ماده به فهرست فعالان برمی‌گردد. ادامه می‌دهید؟' : 'ماده بایگانی می‌شود و در فرم‌ها پیشنهاد نمی‌شود. تاریخچه حفظ می‌شود. ادامه می‌دهید؟')) return;
                    write.mutate({ path: 'inventory/ingredients/' + editing.id + '/archive', method: 'PATCH', body: { archived: !editing.archivedAt } }, { onSuccess: () => setEditing(undefined) });
                  }}
                >
                  {editing.archivedAt ? 'بازگردانی از بایگانی' : 'بایگانی'}
                </button>
              </p>
            )}
          </form>
        </Dialog>
      )}
    </>
  );
}
