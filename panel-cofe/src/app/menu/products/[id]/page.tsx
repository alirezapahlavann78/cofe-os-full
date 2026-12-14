'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import type { Product, Category, Group } from '@cafe/contracts';
import { useRead, useWrite } from '@/lib/api/catalog';
import { Tabs, Load, Field, Currency, text, named, Save } from '@/components/catalog/UI';
import { Choices, choices } from '@/components/catalog/Choices';
import { PageHeader } from '@/components/orders/OrderViews';
export default function Editor() {
  const { id } = useParams<{ id: string }>();
  const create = id === 'new';
  const path = 'menu/products' + (create ? '' : '/' + encodeURIComponent(id));
  const product = useRead<Product>(path, !create);
  const categories = useRead<Category[]>('menu/categories');
  const groups = useRead<Group[]>('menu/groups');
  const write = useWrite();
  const router = useRouter();
  const done = () => router.push('/menu/products');
  if (!create && !product.isSuccess) return <Load query={product} />;
  if (!categories.isSuccess) return <Load query={categories} />;
  if (!groups.isSuccess) return <Load query={groups} />;
  const p = product.data;
  return (
    <>
      <PageHeader
        title={create ? 'محصول جدید' : 'ویرایش محصول'}
        subtitle="قیمت‌ها را با رقم انگلیسی و بدون جداکننده وارد کنید."
      >
        <Link className="op-btn" href="/menu/products">
          بازگشت
        </Link>
      </PageHeader>
      <Tabs />
      <form
        className="catalog editor"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const split = (key: string) =>
            text(f, key)
              .split(/[,،\n]/)
              .map((v) => v.trim())
              .filter(Boolean);
          write.mutate(
            {
              path,
              method: create ? 'POST' : 'PUT',
              body: {
                ...named(f),
                categoryId: text(f, 'categoryId'),
                sku: text(f, 'sku'),
                basePrice: text(f, 'basePrice'),
                currency: text(f, 'currency'),
                imageUrl: text(f, 'imageUrl'),
                description: text(f, 'description'),
                gallery: text(f, 'gallery')
                  .split('\n')
                  .map((url) => url.trim())
                  .filter(Boolean),
                tags: split('tags'),
                preparationTime: Number(f.get('preparationTime')),
                isActive: f.has('isActive'),
                isAvailable: f.has('isAvailable'),
                featured: f.has('featured'),
                variants: choices(f),
                groupIds: f.getAll('group'),
              },
            },
            { onSuccess: done },
          );
        }}
      >
        <div className="stack">
          <section className="surface padded stack">
            <h2>مشخصات محصول</h2>
            <div className="c-fields">
              <Field name="name" label="نام محصول" required value={p?.name} />
              <label>
                دسته‌بندی
                <select name="categoryId" required defaultValue={p?.categoryId ?? ''}>
                  <option value="">انتخاب دسته</option>
                  {categories.data.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <Field label="قیمت پایه" name="basePrice" type="price" value={p?.basePrice} />
              <Currency value={p?.currency} />
              <Field name="sku" label="کد محصول" value={p?.sku} max={50} />
              <Field
                name="preparationTime"
                label="زمان آماده‌سازی (دقیقه)"
                type="number"
                max={1440}
                value={p?.preparationTime ?? 10}
              />
            </div>
            {!categories.data.length && <Link href="/menu/categories">ابتدا یک دسته بسازید</Link>}
            <Field name="description" label="توضیحات" type="textarea" value={p?.description} max={1000} />
            <Field name="tags" label="برچسب‌ها (با ویرگول)" value={p?.tags.join('، ')} max={1000} />
          </section>
          <section className="surface padded stack">
            <h2>تنوع محصول</h2>
            <Choices variant initial={p?.variants} />
          </section>
        </div>
        <div className="stack">
          <section className="surface padded stack">
            <h2>انتشار در منو</h2>
            <Field name="sortOrder" type="number" label="ترتیب نمایش" value={p?.sortOrder} />
            <div className="c-row">
              <Field name="isActive" label="فعال" type="checkbox" value={p?.isActive ?? true} />
              <Field name="isAvailable" label="موجود" type="checkbox" value={p?.isAvailable ?? true} />
              <Field name="featured" label="ویژه" type="checkbox" value={p?.featured} />
            </div>
            <Field name="imageUrl" type="url" label="تصویر اصلی (HTTPS)" max={1000} value={p?.imageUrl} />
            <Field
              name="gallery"
              type="textarea"
              label="گالری (هر خط یک نشانی HTTPS)"
              max={10010}
              value={p?.gallery.join('\n')}
            />
          </section>
          <section className="surface padded stack">
            <h2>افزودنی‌ها</h2>
            {groups.data.map((g) => (
              <label className="check" key={g.id}>
                {g.name} · {g.currency}
                <input
                  type="checkbox"
                  name="group"
                  value={g.id}
                  defaultChecked={p?.links.some((l) => l.group.id === g.id)}
                />
              </label>
            ))}
            <Link href="/menu/settings">مدیریت گروه‌ها</Link>
          </section>
          <Save write={write} label="ذخیره محصول" />
          {p && (
            <button
              type="button"
              disabled={write.isPending}
              className="op-btn danger"
              onClick={() => {
                if (confirm(p.deletedAt ? 'بازیابی این محصول؟' : 'محصول از منو بایگانی شود؟'))
                  write.mutate(
                    { path: path + '/archive', method: 'PATCH', body: { archived: !p.deletedAt } },
                    { onSuccess: done },
                  );
              }}
            >
              {p.deletedAt ? 'بازیابی' : 'بایگانی محصول'}
            </button>
          )}
        </div>
      </form>
    </>
  );
}
