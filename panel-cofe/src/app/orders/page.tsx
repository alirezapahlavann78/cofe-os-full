'use client';

import { useState } from 'react';
import { Plus, SlidersHorizontal } from 'lucide-react';
import { useOrders } from '@/hooks/orders/useOrders';
import type { OrderListFilters } from '@/types/frontend';
import { EmptyState, OrderFilters, OrderPagination, OrderTable } from '@/components/orders/OrderViews';

const initialFilters: OrderListFilters = { page: 1, limit: 20, status: 'ALL', paymentMethod: 'ALL', isDelivery: null };

export default function OrdersPage() {
  const [filters, setFilters] = useState<OrderListFilters>(initialFilters);
  const { result, loading, error } = useOrders(filters);

  const updateFilters = (next: OrderListFilters) => setFilters(next);
  const resetFilters = () => setFilters(initialFilters);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-bold text-amber-700">مدیریت فروش</p><h1 className="mt-1 text-2xl font-black text-slate-900 sm:text-3xl">سفارشات</h1><p className="mt-2 text-sm text-slate-500">همه سفارشات کافه را ببینید، فیلتر کنید و وضعیت هر سفارش را به‌روز کنید.</p></div>
        <button type="button" className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800"><Plus size={17} /> ثبت سفارش جدید</button>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-sm font-bold text-slate-800"><SlidersHorizontal size={18} className="text-amber-600" /> فیلترهای سفارشات</div><span className="text-xs text-slate-500">{result?.meta.total ?? '—'} نتیجه</span></div>

      <OrderFilters filters={filters} onChange={updateFilters} onReset={resetFilters} />

      {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</div>}
      {loading ? <div className="grid place-items-center rounded-2xl border border-dashed border-slate-300 bg-white py-24 text-sm text-slate-500">در حال دریافت سفارشات...</div> : result?.data.length ? <><OrderTable orders={result.data} /><OrderPagination meta={result.meta} onPage={(page) => updateFilters({ ...filters, page })} /></> : <EmptyState title="سفارشی پیدا نشد" description="در حال حاضر سفارشی با این فیلترها وجود ندارد. فیلترها را تغییر دهید یا سفارش جدیدی ثبت کنید." />}
    </div>
  );
}
