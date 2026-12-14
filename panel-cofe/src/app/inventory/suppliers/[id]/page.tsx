'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { inventoryUnits, poStatusLabels, type Ingredient, type Paged, type Supplier } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, WriteError, Alert } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';

export default function SupplierDetails() {
  const { id } = useParams<{ id: string }>();
  const { manage } = useCafeRole();
  const detail = useInventory<Supplier>('inventory/suppliers/' + id);
  const ingredients = useInventory<Paged<Ingredient>>('inventory/ingredients?filter=active&limit=100');
  const write = useInventoryWrite();
  const [selected, setSelected] = useState<string[] | null>(null);
  const s = detail.data;
  const linked = new Set((s?.ingredients ?? []).map((l) => l.ingredient.code));
  const current = selected ?? (ingredients.data?.data ?? []).filter((i) => linked.has(i.code)).map((i) => i.id);
  return (
    <>
      <PageHeader title={s?.name ?? 'تأمین‌کننده'} subtitle={s ? `${s.code} · ${s.isActive ? 'فعال' : 'غیرفعال'}` : undefined} />
      <Tabs />
      <p><Link href="/inventory/suppliers" className="back-link"><ArrowRight size={15} /> بازگشت به تأمین‌کنندگان</Link></p>
      {!detail.isSuccess || !s ? <Load query={detail} /> : (
        <>
          <section className="surface inv-kv">
            <div><small>نام</small><dd>{s.name}</dd></div>
            <div><small>کد</small><dd dir="ltr">{s.code}</dd></div>
            <div><small>رابط</small><dd>{s.contactName || '—'}</dd></div>
            <div><small>تلفن</small><dd dir="ltr">{s.phone || '—'}</dd></div>
            <div><small>ایمیل</small><dd dir="ltr">{s.email || '—'}</dd></div>
            <div><small>نشانی</small><dd>{s.address || '—'}</dd></div>
            <div><small>یادداشت</small><dd>{s.notes || '—'}</dd></div>
            <div><small>وضعیت</small><dd>{s.archivedAt ? 'بایگانی‌شده' : s.isActive ? 'فعال' : 'غیرفعال'}</dd></div>
          </section>
          <h2>مواد تأمین‌شده</h2>
          {!s.ingredients?.length ? <EmptyState title="ماده‌ای به این تأمین‌کننده متصل نشده است" /> : (
            <section className="surface inv-table-wrap">
              <table className="ops-table">
                <thead><tr><th>ماده</th><th>کد</th><th>واحد پایه</th></tr></thead>
                <tbody>
                  {s.ingredients.map((l, idx) => (
                    <tr key={idx}><td>{l.ingredient.name}</td><td dir="ltr">{l.ingredient.code}</td><td>{inventoryUnits[l.ingredient.baseUnit]}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <h2>سابقه سفارش خرید</h2>
          {!s.purchaseOrders?.length ? <EmptyState title="سفارش خریدی برای این تأمین‌کننده ثبت نشده است" /> : (
            <section className="surface inv-table-wrap">
              <table className="ops-table">
                <thead><tr><th>شماره</th><th>وضعیت</th><th>تاریخ</th></tr></thead>
                <tbody>
                  {s.purchaseOrders.map((p) => (
                    <tr key={p.id}>
                      <td><Link href={'/inventory/purchase-orders/' + p.id} dir="ltr">{p.number}</Link></td>
                      <td><span className="inv-badge">{poStatusLabels[p.status] ?? p.status}</span></td>
                      <td>{formatDateFa(p.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {manage ? (
            <>
              <h2>مواد تأمین‌شده</h2>
              {!ingredients.isSuccess ? <Load query={ingredients} /> : (
                <section className="surface">
                  <div className="inv-form">
                    <fieldset className="full c-row" style={{ border: 0, padding: 0 }}>
                      <legend>انتخاب مواد این تأمین‌کننده</legend>
                      {ingredients.data.data.map((i) => (
                        <label key={i.id} className="check">
                          <input
                            type="checkbox"
                            checked={current.includes(i.id)}
                            onChange={(e) => setSelected(e.target.checked ? [...current, i.id] : current.filter((x) => x !== i.id))}
                          />
                          {i.name}
                        </label>
                      ))}
                    </fieldset>
                    <WriteError error={write.error} />
                    {write.isSuccess && <Alert>فهرست مواد ذخیره شد.</Alert>}
                    <div className="full">
                      <button
                        className="op-btn primary"
                        onClick={() => {
                          if (!confirm('فهرست مواد تأمین‌شده این تأمین‌کننده جایگزین می‌شود. ادامه می‌دهید؟')) return;
                          write.mutate({ path: 'inventory/suppliers/' + id + '/ingredients', method: 'PUT', body: { ingredientIds: current } });
                        }}
                        disabled={write.isPending}
                      >
                        ذخیره مواد تأمین‌شده
                      </button>
                    </div>
                  </div>
                </section>
              )}
            </>
          ) : (
            <p><small>ویرایش مواد تأمین‌شده فقط برای مالک یا مدیر مجاز است. تعداد فعلی: {toFa(current.length)} ماده.</small></p>
          )}
        </>
      )}
    </>
  );
}
