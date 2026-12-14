'use client';
import { useState } from 'react';
import { movementTypes, type Movement, type Paged, type MovementType } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, BranchPicker, NoBranches, Pager, WriteError, Dialog } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite, useBranch, query, requestId } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';

export default function MovementsPage() {
  const { identity, manage } = useCafeRole();
  const { branches, branch, query: branchQuery } = useBranch(identity);
  const [type, setType] = useState(''), [search, setSearch] = useState(''), [dateFrom, setFrom] = useState(''), [dateTo, setTo] = useState(''), [page, setPage] = useState(1);
  const [reverseOf, setReverseOf] = useState<Movement | null>(null);
  const list = useInventory<Paged<Movement>>('inventory/movements' + query({ branchId: branch?.id, type, search, dateFrom, dateTo, page, limit: 25 }));
  const write = useInventoryWrite();
  const reversible = (m: Movement) => !['PURCHASE_RECEIVED', 'TRANSFER_IN', 'TRANSFER_OUT', 'SALE_CONSUMPTION'].includes(m.type) && m.type !== 'REVERSAL';
  return (
    <>
      <PageHeader title="گردش کالا" subtitle="دفتر تغییرناپذیر ورود و خروج انبار؛ اصلاح فقط با سند برگشت">
        <BranchPicker />
      </PageHeader>
      <Tabs />
      {branchQuery.isPending ? <Load query={branchQuery} /> : !branches.length ? <NoBranches /> : (
        <>
          <div className="inv-tools">
            <input aria-label="جستجو" placeholder="نام یا کد ماده" value={search} maxLength={100} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <select aria-label="نوع گردش" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
              <option value="">همه انواع</option>
              {(Object.keys(movementTypes) as MovementType[]).map((t) => <option key={t} value={t}>{movementTypes[t]}</option>)}
            </select>
            <label>از تاریخ<input type="date" value={dateFrom} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></label>
            <label>تا تاریخ<input type="date" value={dateTo} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></label>
          </div>
          {!list.isSuccess ? <Load query={list} /> : !list.data.data.length ? (
            <EmptyState title="گردشی با این فیلترها پیدا نشد" />
          ) : (
            <section className="surface inv-table-wrap">
              <table className="ops-table">
                <thead><tr><th>نوع</th><th>ماده</th><th>شعبه</th><th>مقدار</th><th>مانده</th><th>بهای واحد</th><th>هزینه کل</th><th>مرجع / یادداشت</th><th>زمان</th><th /></tr></thead>
                <tbody>
                  {list.data.data.map((m) => (
                    <tr key={m.id}>
                      <td><span className="inv-badge">{movementTypes[m.type]}</span></td>
                      <td>{m.ingredient.name}</td><td>{m.branch.name}</td>
                      <td dir="ltr">{toFa(m.quantity)} {m.ingredient.baseUnit}</td>
                      <td dir="ltr">{toFa(m.balanceAfter)}</td>
                      <td>{m.unitCost && Number(m.unitCost) > 0 ? formatMoney(m.unitCost, branch?.currency) : '—'}</td>
                      <td>{m.totalCost && Number(m.totalCost) > 0 ? formatMoney(m.totalCost, branch?.currency) : '—'}</td>
                      <td>{m.referenceType ?? '—'}{m.note && <small className="block">{m.note}</small>}</td>
                      <td>{formatDateFa(m.createdAt)}</td>
                      <td>{manage && reversible(m) && <button className="op-btn" onClick={() => { write.reset(); setReverseOf(m); }}>برگشت</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <Pager meta={list.data?.meta ?? { page: 1, totalPages: 1, total: 0 }} onPage={setPage} />
          {reverseOf && (
            <Dialog title="ثبت سند برگشت" close={() => setReverseOf(null)}>
              <form
                className="inv-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const note = String(new FormData(e.currentTarget).get('note') ?? '').trim();
                  if (!confirm('سند برگشت با همان مقدار و بهای سند اصلی ثبت می‌شود و سند اصلی تغییر نمی‌کند. ادامه می‌دهید؟')) return;
                  write.mutate({ path: 'inventory/movements/' + reverseOf.id + '/reverse', body: { requestId: requestId(), note } }, { onSuccess: () => setReverseOf(null) });
                }}
              >
                <p>برگشت سند {movementTypes[reverseOf.type]} به مقدار {toFa(reverseOf.quantity)} {reverseOf.ingredient.baseUnit}</p>
                <label className="full">دلیل برگشت<input name="note" required maxLength={500} /></label>
                <WriteError error={write.error} />
                <div className="c-row">
                  <button className="op-btn primary" type="submit" disabled={write.isPending}>{write.isPending ? 'در حال ثبت…' : 'ثبت برگشت'}</button>
                  <button className="op-btn" type="button" onClick={() => setReverseOf(null)}>انصراف</button>
                </div>
              </form>
            </Dialog>
          )}
        </>
      )}
    </>
  );
}
