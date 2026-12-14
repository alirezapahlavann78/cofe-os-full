'use client';
import { useState } from 'react';
import type { Group } from '@cafe/contracts';
import { useRead, useWrite } from '@/lib/api/catalog';
import { Tabs, Load, Dialog, Field, Save, Currency, text, named } from '@/components/catalog/UI';
import { Choices, choices } from '@/components/catalog/Choices';
import { EmptyState, PageHeader } from '@/components/orders/OrderViews';
import { toFa } from '@/lib/i18n';
export default function Settings() {
  const path = 'menu/groups';
  const list = useRead<Group[]>(path);
  const write = useWrite();
  const [edit, setEdit] = useState<Group | null>();
  const [error, setError] = useState('');
  function open(v: Group | null) {
    setError('');
    write.reset();
    setEdit(v);
  }
  return (
    <>
      <PageHeader
        title="تنظیمات و افزودنی‌ها"
        subtitle="هر گروه را به چند محصول با واحد پول یکسان متصل کنید."
      >
        <button className="op-btn primary" onClick={() => open(null)}>
          گروه جدید
        </button>
      </PageHeader>
      <Tabs />
      {!list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.length ? (
        <EmptyState title="هنوز گروهی تعریف نشده است" />
      ) : (
        <section className="surface c-list">
          {list.data.map((g) => (
            <button key={g.id} onClick={() => open(g)}>
              <span className="grow">
                <strong>{g.name}</strong>
                <small>{g.options.map((o) => o.name).join('، ')}</small>
              </span>
              <span className="pill">{!g.isAvailable ? 'غیرفعال' : g.min ? 'الزامی' : 'اختیاری'}</span>
              {toFa(g.min)} تا {toFa(g.max)} انتخاب · ویرایش
            </button>
          ))}
        </section>
      )}
      {edit !== undefined && (
        <Dialog title="گروه افزودنی" close={() => setEdit(undefined)}>
          <form
            className="catalog stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const min = Number(f.get('min')),
                max = Number(f.get('max')),
                options = choices(f);
              if (
                min > max ||
                max > options.length ||
                (f.has('active') && min > options.filter((o) => o.isAvailable).length)
              )
                return setError('حداقل و حداکثر را با تعداد گزینه‌های موجود هماهنگ کنید.');
              setError('');
              write.mutate(
                {
                  path: edit ? path + '/' + edit.id : path,
                  method: edit ? 'PUT' : 'POST',
                  body: {
                    ...named(f),
                    currency: text(f, 'currency'),
                    min,
                    max,
                    options,
                    isAvailable: f.has('active'),
                  },
                },
                { onSuccess: () => setEdit(undefined) },
              );
            }}
          >
            <div className="c-fields">
              <Field label="نام گروه" name="name" required value={edit?.name} />
              <Currency value={edit?.currency} />
              <Field label="حداقل (صفر: اختیاری)" type="number" name="min" max={50} value={edit?.min} />
              <Field
                label="حداکثر (یک: تک‌انتخاب)"
                type="number"
                name="max"
                min={1}
                max={50}
                value={edit?.max ?? 1}
              />
              <Field name="sortOrder" label="ترتیب نمایش" type="number" value={edit?.sortOrder} />
              <Field name="active" label="فعال" type="checkbox" value={edit?.isAvailable ?? true} />
            </div>
            <Choices initial={edit?.options} />
            {error && <p role="alert">{error}</p>}
            <Save write={write} />
          </form>
        </Dialog>
      )}
    </>
  );
}
