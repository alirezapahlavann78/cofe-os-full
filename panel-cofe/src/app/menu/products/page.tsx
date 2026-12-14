'use client';
import { useState } from 'react';
import Link from 'next/link';
import type { Category } from '@cafe/contracts';
import { useRead, useWrite, message, type Products } from '@/lib/api/catalog';
import { Tabs, Load, Photo } from '@/components/catalog/UI';
import { EmptyState, OrderPagination, PageHeader } from '@/components/orders/OrderViews';
import { formatMoney } from '@/lib/money';
import { toFa } from '@/lib/i18n';
export default function List() {
  const [ids, select] = useState<string[]>([]),
    [page, setPage] = useState(1),
    [filters, setFilters] = useState({ filter: 'activeList', search: '', categoryId: '' });
  const categories = useRead<Category[]>('menu/categories?filter=all');
  const params = new URLSearchParams({ ...filters, page: String(page) });
  if (filters.filter === 'activeList') params.delete('filter');
  if (!filters.categoryId) params.delete('categoryId');
  const list = useRead<Products>('menu/products?' + params);
  const write = useWrite();
  function change(next: Partial<typeof filters>) {
    setFilters({ ...filters, ...next });
    setPage(1);
    select([]);
  }
  function bulk(isAvailable: boolean) {
    if (!confirm('تغییر موجودی محصولات انتخابی؟')) return;
    write.mutate(
      { path: 'menu/availability', method: 'PATCH', body: { ids, isAvailable } },
      { onSuccess: () => select([]) },
    );
  }
  return (
    <>
      <PageHeader title="محصولات" subtitle="قیمت، تنوع و دسترسی محصولات">
        <Link className="op-btn primary" href="/menu/products/new">
          محصول جدید
        </Link>
      </PageHeader>
      <Tabs />
      <div className="catalog c-row">
        <input
          maxLength={100}
          placeholder="نام، کد یا برچسب"
          value={filters.search}
          onChange={(e) => change({ search: e.target.value })}
        />
        <select aria-label="دسته‌بندی" onChange={(e) => change({ categoryId: e.target.value })}>
          <option value="">همه دسته‌ها</option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select aria-label="وضعیت" onChange={(e) => change({ filter: e.target.value })}>
          {Object.entries({
            activeList: 'همه محصولات',
            available: 'موجود',
            unavailable: 'ناموجود',
            active: 'فعال',
            inactive: 'غیرفعال',
            archived: 'بایگانی',
          }).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {!!ids.length && (
          <>
            {toFa(ids.length)} انتخاب
            <button className="op-btn" disabled={write.isPending} onClick={() => bulk(true)}>
              موجود
            </button>
            <button className="op-btn danger" disabled={write.isPending} onClick={() => bulk(false)}>
              ناموجود
            </button>
          </>
        )}
      </div>
      {write.error && <p role="alert">{message(write.error)}</p>}
      {!categories.isSuccess ? (
        <Load query={categories} />
      ) : !list.isSuccess ? (
        <Load query={list} />
      ) : (
        <section className="surface c-list">
          {!list.data.data.length && <EmptyState title="محصولی یافت نشد" />}
          {list.data.data.map((p) => (
            <div className="c-product" key={p.id}>
              {!p.deletedAt && (
                <input
                  type="checkbox"
                  aria-label={'انتخاب ' + p.name}
                  checked={ids.includes(p.id)}
                  onChange={(e) =>
                    select(e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id))
                  }
                />
              )}
              <Photo src={p.imageUrl} />
              <Link className="grow" href={'/menu/products/' + p.id}>
                <strong>{p.name}</strong>
                <small>
                  {categories.data.find((c) => c.id === p.categoryId)?.name ?? 'نیاز به دسته'} ·{' '}
                  {p.sku || 'بدون کد'}
                </small>
              </Link>
              <bdi>{p.currency ? formatMoney(p.basePrice, p.currency) : 'واحد نامشخص'}</bdi>
              <span className="pill">
                {p.deletedAt ? 'بایگانی' : !p.isActive ? 'غیرفعال' : p.isAvailable ? 'موجود' : 'ناموجود'}
              </span>
              <Link href={'/menu/products/' + p.id}>ویرایش</Link>
            </div>
          ))}
          <OrderPagination
            meta={list.data.meta}
            onPage={(n) => {
              setPage(n);
              select([]);
            }}
          />
        </section>
      )}
    </>
  );
}
