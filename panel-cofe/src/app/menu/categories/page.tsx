'use client';
import { useState } from 'react';
import type { Category } from '@cafe/contracts';
import { Plus } from 'lucide-react';
import { useRead, useWrite } from '@/lib/api/catalog';
import { Tabs, Load, Dialog, Photo, Field, Save, text, named } from '@/components/catalog/UI';
import { EmptyState, PageHeader } from '@/components/orders/OrderViews';
import { toFa } from '@/lib/i18n';
export default function Categories() {
  const [q, setQ] = useState(''),
    [filter, setFilter] = useState('all'),
    [edit, setEdit] = useState<Category | null>();
  const path = 'menu/categories';
  const list = useRead<Category[]>(path + '?' + new URLSearchParams({ filter, search: q }));
  const write = useWrite();
  function open(c: Category | null) {
    write.reset();
    setEdit(c);
  }
  return (
    <>
      <PageHeader title="دسته‌بندی‌ها" subtitle="چیدمان و نمایش بخش‌های منو">
        <button className="op-btn primary" onClick={() => open(null)}>
          <Plus size={17} />
          دسته جدید
        </button>
      </PageHeader>
      <Tabs />
      <div className="catalog c-row">
        <input placeholder="جستجوی دسته" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="وضعیت" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">همه دسته‌ها</option>
          <option value="visible">نمایان</option>
          <option value="hidden">پنهان</option>
          <option value="archived">بایگانی</option>
        </select>
      </div>
      {!list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.length ? (
        <EmptyState title="دسته‌ای پیدا نشد" />
      ) : (
        <section className="surface c-list">
          {list.data.map((c) => (
            <button key={c.id} onClick={() => open(c)}>
              <Photo src={c.imageUrl} />
              <span className="grow">
                <strong>{c.name}</strong>
                <small>
                  {c.english} · {toFa(c._count.products)} محصول
                </small>
              </span>
              <span>ترتیب {toFa(c.sortOrder)}</span>
              <span className="pill">{c.archived ? 'بایگانی' : c.visible ? 'نمایان' : 'پنهان'}</span>ویرایش
            </button>
          ))}
        </section>
      )}
      {edit !== undefined && (
        <Dialog title={edit ? 'ویرایش دسته' : 'دسته جدید'} close={() => setEdit(undefined)}>
          <form
            className="catalog stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                !edit?.archived &&
                f.has('archived') &&
                !confirm('دسته از منو کنار گذاشته می‌شود. محصولات حذف نخواهند شد. ادامه می‌دهید؟')
              )
                return;
              write.mutate(
                {
                  path: edit ? path + '/' + edit.id : path,
                  method: edit ? 'PUT' : 'POST',
                  body: {
                    ...named(f),
                    description: text(f, 'description'),
                    imageUrl: text(f, 'imageUrl'),
                    english: text(f, 'english'),
                    visible: f.has('visible'),
                    archived: f.has('archived'),
                    compact: f.has('compact'),
                  },
                },
                { onSuccess: () => setEdit(undefined) },
              );
            }}
          >
            <div className="c-fields">
              <Field name="name" label="نام دسته" required value={edit?.name} />
              <Field name="english" label="نام انگلیسی" value={edit?.english} />
              <Field name="sortOrder" type="number" label="ترتیب نمایش" value={edit?.sortOrder} />
              <Field name="imageUrl" label="تصویر (HTTPS)" type="url" max={1000} value={edit?.imageUrl} />
            </div>
            <Field name="description" type="textarea" label="توضیحات" max={1000} value={edit?.description} />
            <div className="c-row">
              <Field name="visible" type="checkbox" label="نمایش در منو" value={edit?.visible ?? true} />
              <Field name="compact" type="checkbox" label="نمایش فشرده" value={edit?.compact} />
              {edit && <Field name="archived" type="checkbox" label="بایگانی" value={edit.archived} />}
            </div>
            <Save write={write} />
          </form>
        </Dialog>
      )}
    </>
  );
}
