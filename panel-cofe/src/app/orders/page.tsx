'use client';
import { useEffect, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { ORDER_STATUSES, PAYMENT_METHODS, type OrderQuery } from '@cafe/contracts/orders';
import { useOrders } from '@/hooks/orders/useOrders';
import { STATUS_CONFIG } from '@/lib/status';
import { PAYMENT_METHOD_LABELS } from '@/types/frontend';
import { toFa } from '@/lib/i18n';
import {
  OrderTable,
  PageHeader,
  LoadingSkeleton,
  ErrorState,
  OrderPagination,
} from '@/components/orders/OrderViews';

const initial: OrderQuery = { page: 1, limit: 15, sort: 'newest' };
function OrderFilters({ query, change }: { query: OrderQuery; change: (q: OrderQuery) => void }) {
  const [term, setTerm] = useState(query.search ?? '');
  function patch(next: Partial<OrderQuery>) {
    change({ ...query, ...next, page: 1 });
  }
  useEffect(() => {
    if (term === (query.search ?? '')) return;
    const timer = setTimeout(() => change({ ...query, search: term, page: 1 }), 320);
    return () => clearTimeout(timer);
  }, [change, term, query]);
  return (
    <div className="filters surface">
      <label className="filter-search">
        <Search size={17} />
        <input
          aria-label="جستجو"
          placeholder="شناسه، ثبت‌کننده یا محصول"
          maxLength={100}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      <select
        aria-label="وضعیت"
        value={query.status ?? ''}
        onChange={(e) => patch({ status: (e.target.value as OrderQuery['status']) || undefined })}
      >
        <option value="">همه وضعیت‌ها</option>
        {ORDER_STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_CONFIG[s].label}
          </option>
        ))}
      </select>
      <select
        aria-label="روش پرداخت"
        value={query.paymentMethod ?? ''}
        onChange={(e) =>
          patch({ paymentMethod: (e.target.value as OrderQuery['paymentMethod']) || undefined })
        }
      >
        <option value="">همه روش‌های پرداخت</option>
        {PAYMENT_METHODS.map((s) => (
          <option key={s} value={s}>
            {PAYMENT_METHOD_LABELS[s]}
          </option>
        ))}
      </select>
      <select
        aria-label="مرتب‌سازی"
        value={query.sort}
        onChange={(e) => patch({ sort: e.target.value as OrderQuery['sort'] })}
      >
        <option value="newest">جدیدترین</option>
        <option value="oldest">قدیمی‌ترین</option>
      </select>
      <label>
        از تاریخ
        <input
          type="date"
          max={query.dateTo}
          value={query.dateFrom ?? ''}
          onChange={(e) => patch({ dateFrom: e.target.value })}
        />
      </label>
      <label>
        تا تاریخ
        <input
          type="date"
          min={query.dateFrom}
          value={query.dateTo ?? ''}
          onChange={(e) => patch({ dateTo: e.target.value })}
        />
      </label>
      <button
        className="op-btn"
        onClick={() => {
          setTerm('');
          change(initial);
        }}
      >
        <SlidersHorizontal size={16} />
        حذف فیلترها
      </button>
    </div>
  );
}
export default function OrdersPage() {
  const [query, setQuery] = useState(initial);
  const result = useOrders(query);
  return (
    <>
      <PageHeader title="سفارش‌ها" subtitle="جستجو و پیگیری سفارش‌های کافه" />
      <OrderFilters query={query} change={setQuery} />
      <section className="surface">
        <div className="panel-title">
          <h2>فهرست سفارش‌ها</h2>
          {result.isSuccess && <span>{toFa(result.data.meta.total)} سفارش</span>}
        </div>
        {result.isError ? (
          <ErrorState retry={result.refetch} />
        ) : !result.data ? (
          <LoadingSkeleton />
        ) : (
          <>
            <OrderTable orders={result.data.data} />
            <OrderPagination meta={result.data.meta} onPage={(page) => setQuery({ ...query, page })} />
          </>
        )}
      </section>
    </>
  );
}
