'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { inventoryUnits, movementTypes, wasteReasons, type Batch, type Ingredient, type Movement, type Paged, type StockResponse, type WasteRecord } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, BranchPicker, StatusPill, Pager } from '@/components/inventory/UI';
import { useInventory, query } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';

export default function IngredientDetails() {
  const { id } = useParams<{ id: string }>();
  const { identity, manage } = useCafeRole();
  const { branch } = useBranchSafe(identity);
  const [page, setPage] = useState(1);
  const detail = useInventory<Ingredient>('inventory/ingredients/' + id);
  const stock = useInventory<StockResponse>('inventory/stock' + query({ ingredientId: id, branchId: branch?.id }));
  const movements = useInventory<Paged<Movement>>('inventory/movements' + query({ ingredientId: id, branchId: branch?.id, page, limit: 15 }));
  const batches = useInventory<Paged<Batch>>('inventory/batches' + query({ ingredientId: id, branchId: branch?.id, filter: 'all', limit: 50 }));
  const waste = useInventory<Paged<WasteRecord>>('inventory/waste' + query({ ingredientId: id, branchId: branch?.id, limit: 10 }));
  const i = detail.data;
  const row = stock.data?.data[0];
  return (
    <>
      <PageHeader title={i?.name ?? 'جزئیات ماده اولیه'} subtitle={i ? `${i.code} · واحد پایه ${inventoryUnits[i.baseUnit]}` : undefined}>
        <BranchPicker />
      </PageHeader>
      <Tabs />
      <p><Link href="/inventory/ingredients" className="back-link"><ArrowRight size={15} /> بازگشت به مواد اولیه</Link></p>
      {!detail.isSuccess || !i ? (
        <Load query={detail} />
      ) : (
        <>
          <section className="surface inv-kv">
            <div><small>نام</small><dd>{i.name}</dd></div>
            <div><small>عنوان انگلیسی</small><dd dir="ltr">{i.english || '—'}</dd></div>
            <div><small>دسته‌بندی</small><dd>{i.category?.name ?? '—'}</dd></div>
            <div><small>واحد پایه</small><dd>{inventoryUnits[i.baseUnit]}</dd></div>
            <div><small>حداقل موجودی</small><dd>{toFa(i.minStock)} {inventoryUnits[i.baseUnit]}</dd></div>
            <div><small>موجودی مطلوب</small><dd>{toFa(i.preferredStock)}</dd></div>
            <div><small>تأمین‌کننده پیش‌فرض</small><dd>{i.defaultSupplier?.name ?? '—'}</dd></div>
            <div><small>وضعیت</small><dd>{i.archivedAt ? 'بایگانی‌شده' : i.isActive ? 'فعال' : 'غیرفعال'}</dd></div>
            <div><small>توضیحات</small><dd>{i.description || '—'}</dd></div>
            <div><small>یادداشت</small><dd>{i.notes || '—'}</dd></div>
            <div><small>تأمین‌کنندگان مرتبط</small><dd>{i.supplierLinks?.map((l) => l.supplier.name).join('، ') || '—'}</dd></div>
            <div><small>آخرین به‌روزرسانی</small><dd>{formatDateFa(i.updatedAt)}</dd></div>
          </section>
          <section className="surface inv-kv">
            <div><small>موجودی فعلی ({branch?.name ?? 'شعبه فعال'})</small><dd>{row ? `${toFa(row.quantity)} ${inventoryUnits[row.unit]}` : 'بدون موجودی ثبت‌شده'}</dd></div>
            <div><small>در مسیر انتقال</small><dd>{row ? toFa(row.inTransit) : '۰'}</dd></div>
            <div><small>میانگین بهای واحد</small><dd>{row && Number(row.avgCost) > 0 ? formatMoney(row.avgCost, branch?.currency) : 'نامشخص'}</dd></div>
            <div><small>آخرین گردش</small><dd>{row?.lastMovementAt ? formatDateFa(row.lastMovementAt) : '—'}</dd></div>
            {manage && (
              <div>
                <small>عملیات</small>
                <dd className="c-row">
                  <Link className="op-btn" href="/inventory/adjustments">اصلاح موجودی</Link>
                  <Link className="op-btn" href="/inventory/waste">ثبت ضایعات</Link>
                </dd>
              </div>
            )}
          </section>
          <h2>بچ‌ها</h2>
          {!batches.isSuccess ? <Load query={batches} /> : !batches.data.data.length ? (
            <EmptyState title="بچی برای این ماده ثبت نشده است"><span>بچ‌ها هنگام دریافت سفارش خرید یا انتقال ساخته می‌شوند.</span></EmptyState>
          ) : (
            <section className="surface inv-table-wrap">
              <table className="ops-table">
                <thead><tr><th>کد بچ</th><th>شعبه</th><th>دریافتی</th><th>باقی‌مانده</th><th>بهای واحد</th><th>انقضا</th><th>وضعیت</th></tr></thead>
                <tbody>
                  {batches.data.data.map((b) => (
                    <tr key={b.id}>
                      <td dir="ltr">{b.code}</td><td>{b.branch.name}</td>
                      <td dir="ltr">{toFa(b.receivedQuantity)}</td><td dir="ltr">{toFa(b.remainingQuantity)}</td>
                      <td>{Number(b.unitCost) > 0 ? formatMoney(b.unitCost, branch?.currency) : 'نامشخص'}</td>
                      <td>{b.expiresAt ? formatDateFa(b.expiresAt) : 'بدون تاریخ'}</td>
                      <td><StatusPill status={b.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <h2>گردش کالا</h2>
          {!movements.isSuccess ? <Load query={movements} /> : !movements.data.data.length ? (
            <EmptyState title="گردشی برای این ماده ثبت نشده است" />
          ) : (
            <section className="surface inv-table-wrap">
              <table className="ops-table">
                <thead><tr><th>نوع</th><th>مقدار</th><th>مانده</th><th>بهای واحد</th><th>مرجع</th><th>کاربر</th><th>زمان</th></tr></thead>
                <tbody>
                  {movements.data.data.map((m) => (
                    <tr key={m.id}>
                      <td><span className="inv-badge">{movementTypes[m.type]}</span></td>
                      <td dir="ltr">{toFa(m.quantity)}</td><td dir="ltr">{toFa(m.balanceAfter)}</td>
                      <td>{m.unitCost && Number(m.unitCost) > 0 ? formatMoney(m.unitCost, branch?.currency) : '—'}</td>
                      <td>{m.referenceType ?? '—'} {m.note && <small>{m.note}</small>}</td>
                      <td dir="ltr">{m.userId.slice(-6)}</td><td>{formatDateFa(m.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <Pager meta={movements.data?.meta ?? { page: 1, totalPages: 1, total: 0 }} onPage={setPage} />
          <h2>ضایعات اخیر</h2>
          {waste.isSuccess && waste.data.data.length > 0 && (
            <section className="surface inv-table-wrap">
              <table className="ops-table">
                <thead><tr><th>مقدار</th><th>دلیل</th><th>توضیح</th><th>زمان</th></tr></thead>
                <tbody>
                  {waste.data.data.map((w) => (
                    <tr key={w.id}>
                      <td dir="ltr">{toFa(w.baseQuantity)} {inventoryUnits[w.ingredient.baseUnit]}</td>
                      <td>{wasteReasons[w.reason] ?? w.reason}</td><td>{w.description || '—'}</td><td>{formatDateFa(w.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </>
  );
}
import { useBranch } from '@/lib/api/inventory';
function useBranchSafe(identity: string) {
  return useBranch(identity);
}
