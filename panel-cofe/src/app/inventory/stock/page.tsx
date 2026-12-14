'use client';
import { useState } from 'react';
import Link from 'next/link';
import { inventoryUnits, type StockResponse } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, BranchPicker, NoBranches, Pager } from '@/components/inventory/UI';
import { useInventory, useBranch, query } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';
import { useSearchParams } from 'next/navigation';

const labels: Record<string, string> = { ok: 'سالم', low: 'کم', out: 'تمام‌شده' };
export default function StockPage() {
  const params = useSearchParams();
  const { identity } = useCafeRole();
  const { branches, branch, query: branchQuery } = useBranch(identity);
  const [search, setSearch] = useState(''), [sort, setSort] = useState('recent'), [page, setPage] = useState(1);
  const stockFilter = params.get('stock') ?? 'all';
  const [status, setStatus] = useState(stockFilter);
  const list = useInventory<StockResponse>('inventory/stock' + query({ branchId: branch?.id, search, sort, stock: status === 'all' ? undefined : status, page, limit: 25 }));
  return (
    <>
      <PageHeader title="موجودی انبار" subtitle="مانده هر ماده در شعبه فعال بر پایه دفتر گردش کالا">
        <BranchPicker />
      </PageHeader>
      <Tabs />
      {branchQuery.isPending ? <Load query={branchQuery} /> : !branches.length ? <NoBranches /> : (
        <>
          <div className="inv-tools">
            <input aria-label="جستجو" placeholder="نام یا کد ماده" value={search} maxLength={100} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <select aria-label="وضعیت موجودی" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="all">همه</option><option value="ok">سالم</option><option value="low">کم</option><option value="out">تمام‌شده</option>
              <option value="expiring">دارای بچ نزدیک انقضا</option><option value="expired">دارای بچ منقضی</option>
            </select>
            <select aria-label="مرتب‌سازی" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="recent">آخرین گردش</option><option value="name">نام</option><option value="quantity">مقدار</option>
            </select>
          </div>
          {list.isSuccess && (
            <div className="inv-grid">
              <div className="surface inv-card"><small>ارزش تقریبی</small><b>{formatMoney(list.data.totals.value, branch?.currency)}</b></div>
              <div className="surface inv-card"><small>کم</small><b>{toFa(list.data.totals.low)}</b></div>
              <div className="surface inv-card"><small>تمام‌شده</small><b>{toFa(list.data.totals.out)}</b></div>
              <div className="surface inv-card"><small>انقضا</small><b>{toFa(list.data.totals.expired + list.data.totals.expiring)}</b></div>
            </div>
          )}
          {!list.isSuccess ? <Load query={list} /> : !list.data.data.length ? (
            <EmptyState title="موجودی‌ای ثبت نشده است"><span>با ثبت موجودی افتتاحیه یا دریافت خرید شروع کنید.</span></EmptyState>
          ) : (
            <section className="surface inv-table-wrap">
              <table className="ops-table">
                <thead><tr><th>ماده</th><th>شعبه</th><th>موجودی</th><th>در مسیر</th><th>کل</th><th>میانگین بها</th><th>حداقل</th><th>وضعیت</th><th>آخرین گردش</th></tr></thead>
                <tbody>
                  {list.data.data.map((r) => (
                    <tr key={r.id}>
                      <td><Link href={'/inventory/ingredients/' + r.ingredientId}><strong>{r.ingredientName}</strong></Link><small className="block">{r.ingredientCode}</small></td>
                      <td>{r.branchName}</td>
                      <td dir="ltr">{toFa(r.quantity)} {inventoryUnits[r.unit]}</td>
                      <td dir="ltr">{toFa(r.inTransit)}</td>
                      <td dir="ltr">{toFa(r.total)}</td>
                      <td>{Number(r.avgCost) > 0 ? formatMoney(r.avgCost, branch?.currency) : 'نامشخص'}</td>
                      <td dir="ltr">{toFa(r.minStock)}</td>
                      <td><span className={`inv-badge ${r.status}`}>{labels[r.status]}</span></td>
                      <td>{r.lastMovementAt ? formatDateFa(r.lastMovementAt) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <Pager meta={list.data?.meta ?? { page: 1, totalPages: 1, total: 0 }} onPage={setPage} />
        </>
      )}
    </>
  );
}
