'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { inventoryUnits, poStatusLabels, type PurchaseOrder } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader } from '@/components/orders/OrderViews';
import { Tabs, Load, WriteError, Dialog, field } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite, requestId } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney, multiplyDecimal } from '@/lib/money';

const FLOW = ['DRAFT', 'SUBMITTED', 'APPROVED', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED'];
export default function PurchaseOrderDetails() {
  const { id } = useParams<{ id: string }>();
  const { manage, role } = useCafeRole();
  const po = useInventory<PurchaseOrder>('inventory/purchase-orders/' + id);
  const write = useInventoryWrite();
  const [receiving, setReceiving] = useState(false);
  const canReceive = ['CAFE_OWNER', 'CAFE_MANAGER', 'BARISTA', 'CAFE_STAFF'].includes(role);
  const p = po.data;
  const remainingOf = (l: { baseQuantity: string; receivedBase: string }) => Number(l.baseQuantity) - Number(l.receivedBase);
  const act = (action: 'submit' | 'approve' | 'order' | 'cancel') => {
    const text: Record<string, string> = { submit: 'سفارش برای تأیید ارسال می‌شود. ادامه می‌دهید؟', approve: 'سفارش تأیید می‌شود. ادامه می‌دهید؟', order: 'سفارش به‌عنوان ثبت‌شده نزد تأمین‌کننده علامت می‌خورد. ادامه می‌دهید؟', cancel: 'سفارش لغو می‌شود. ادامه می‌دهید؟' };
    if (!confirm(text[action])) return;
    write.mutate({ path: 'inventory/purchase-orders/' + id + '/' + action, body: { requestId: requestId(), reason: '' } });
  };
  if (!po.isSuccess || !p) return (<><PageHeader title="سفارش خرید" /><Tabs /><Load query={po} /></>);
  const stepIndex = FLOW.indexOf(p.status);
  return (
    <>
      <PageHeader title={`سفارش خرید ${p.number}`} subtitle={`${p.supplier.name} · ${p.branch.name}`} />
      <Tabs />
      <p><Link href="/inventory/purchase-orders" className="back-link"><ArrowRight size={15} /> بازگشت به سفارش‌های خرید</Link></p>
      <ol className="inv-steps" aria-label="مراحل سفارش">
        {FLOW.map((s, i) => (
          <li key={s} className={stepIndex > i || ['RECEIVED'].includes(p.status) ? 'done' : ''} aria-current={p.status === s ? 'step' : undefined}>{poStatusLabels[s]}</li>
        ))}
        {p.status === 'CANCELLED' && <li className="done">لغو‌شده</li>}
      </ol>
      <section className="surface inv-kv">
        <div><small>وضعیت</small><dd><span className={`inv-badge ${p.status}`}>{poStatusLabels[p.status] ?? p.status}</span></dd></div>
        <div><small>تأمین‌کننده</small><dd>{p.supplier.name}</dd></div>
        <div><small>شعبه مقصد</small><dd>{p.branch.name}</dd></div>
        <div><small>واحد پول</small><dd dir="ltr">{p.currency}</dd></div>
        <div><small>تاریخ تحویل مورد انتظار</small><dd>{p.expectedDate ? formatDateFa(p.expectedDate) : '—'}</dd></div>
        <div><small>ایجاد</small><dd>{formatDateFa(p.createdAt)}</dd></div>
        <div><small>یادداشت</small><dd>{p.notes || '—'}</dd></div>
        <div><small>مجموع برآوردی</small><dd>{formatMoney(p.lines!.reduce((sum, l) => addMoney(sum, multiplyDecimal(l.quantity, l.expectedUnitCost)), '0'), p.currency)}</dd></div>
      </section>
      <div className="inv-tools">
        {p.status === 'DRAFT' && <button className="op-btn primary" disabled={write.isPending} onClick={() => act('submit')}>ارسال برای تأیید</button>}
        {p.status === 'SUBMITTED' && manage && <button className="op-btn primary" disabled={write.isPending} onClick={() => act('approve')}>تأیید سفارش</button>}
        {p.status === 'APPROVED' && <button className="op-btn primary" disabled={write.isPending} onClick={() => act('order')}>ثبت به‌عنوان سفارش‌شده</button>}
        {p.status === 'ORDERED' && canReceive && <button className="op-btn primary" onClick={() => { write.reset(); setReceiving(true); }}>دریافت کالا</button>}
        {['ORDERED', 'PARTIALLY_RECEIVED'].includes(p.status) && canReceive && p.status === 'PARTIALLY_RECEIVED' && <button className="op-btn primary" onClick={() => { write.reset(); setReceiving(true); }}>دریافت باقی‌مانده</button>}
        {['DRAFT', 'SUBMITTED', 'APPROVED', 'ORDERED'].includes(p.status) && manage && <button className="op-btn danger" disabled={write.isPending} onClick={() => act('cancel')}>لغو سفارش</button>}
      </div>
      <WriteError error={write.error} />
      <h2>ردیف‌های سفارش</h2>
      <section className="surface inv-table-wrap">
        <table className="ops-table">
          <thead><tr><th>ماده</th><th>مقدار سفارش</th><th>معادل پایه</th><th>دریافت‌شده (پایه)</th><th>باقی‌مانده</th><th>بهای واحد</th><th>هزینه برآوردی</th><th>یادداشت</th></tr></thead>
          <tbody>
            {p.lines!.map((l) => (
              <tr key={l.id}>
                <td><strong>{l.ingredient.name}</strong><small className="block">{l.ingredient.code}</small></td>
                <td dir="ltr">{toFa(l.quantity)} {inventoryUnits[l.unit]}</td>
                <td dir="ltr">{toFa(l.baseQuantity)} {inventoryUnits[l.ingredient.baseUnit]}</td>
                <td dir="ltr">{toFa(l.receivedBase)}</td>
                <td dir="ltr">{toFa(Math.max(0, remainingOf(l)).toString())}</td>
                <td>{formatMoney(l.expectedUnitCost, p.currency)}</td>
                <td>{formatMoney(multiplyDecimal(l.quantity, l.expectedUnitCost), p.currency)}</td>
                <td>{l.note || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {!!p.receipts?.length && (
        <>
          <h2>رسیدهای ثبت‌شده</h2>
          <section className="surface c-list">
            {p.receipts.map((r) => (
              <div key={r.id} style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
                <strong>رسید {formatDateFa(r.receivedAt)}</strong>
                <small className="block">{r.lines.map((l) => `${l.ingredient.name}: ${toFa(l.baseQuantity)} (بهای ${formatMoney(l.unitCost, p.currency)})`).join(' · ')}{r.note ? ' · ' + r.note : ''}</small>
              </div>
            ))}
          </section>
        </>
      )}
      {receiving && canReceive && (
        <Dialog title="ثبت دریافت کالا" close={() => setReceiving(false)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const lines: { lineId: string; quantity: string; unit: string; unitCost: string; expiresAt?: string; batchCode: string; note: string }[] = [];
              const errors: string[] = [];
              p.lines!.forEach((l, idx) => {
                const qty = field(f, 'qty-' + l.id);
                if (!qty) return;
                if (!/^\d{1,12}(\.\d{1,4})?$/.test(qty)) { errors.push(`مقدار ردیف ${idx + 1} معتبر نیست`); return; }
                const cost = field(f, 'cost-' + l.id);
                if (!/^\d{1,9}(\.\d{1,4})?$/.test(cost)) { errors.push(`بهای ردیف ${idx + 1} معتبر نیست`); return; }
                const unit = field(f, 'unit-' + l.id) || l.unit;
                const remaining = remainingOf(l);
                const factor = (unit === 'KG' && l.ingredient.baseUnit === 'G') || (unit === 'L' && l.ingredient.baseUnit === 'ML') ? 1000 : 1;
                if (Number(qty) * factor > remaining + 1e-9) { errors.push(`مقدار ردیف ${idx + 1} از باقی‌مانده بیشتر است`); return; }
                const expiresAt = field(f, 'exp-' + l.id);
                lines.push({ lineId: l.id, quantity: qty, unit, unitCost: cost, ...(expiresAt && { expiresAt }), batchCode: field(f, 'batch-' + l.id), note: field(f, 'note-' + l.id) });
              });
              if (!lines.length) { alert('حداقل مقدار یک ردیف را وارد کنید.'); return; }
              if (errors.length) { alert(errors.join('\n')); return; }
              if (!confirm('دریافت کالا موجودی انبار را افزایش می‌دهد و بچ‌های جدید می‌سازد. ادامه می‌دهید؟')) return;
              write.mutate(
                { path: 'inventory/purchase-orders/' + id + '/receive', body: { requestId: requestId(), note: field(f, 'note'), lines } },
                { onSuccess: () => setReceiving(false) },
              );
            }}
          >
            {p.lines!.map((l) => (
              <div className="inv-line full" key={l.id}>
                <strong className="full">{l.ingredient.name} · باقی‌مانده <bdi dir="ltr">{toFa(Math.max(0, remainingOf(l)).toString())} {inventoryUnits[l.ingredient.baseUnit]}</bdi></strong>
                <label>مقدار دریافت<input name={'qty-' + l.id} dir="ltr" inputMode="decimal" placeholder="مثلاً 500" /></label>
                <label>
                  واحد
                  <select name={'unit-' + l.id} defaultValue={l.unit}>
                    {(l.ingredient.baseUnit === 'G' || l.ingredient.baseUnit === 'KG' ? ['G', 'KG'] : l.ingredient.baseUnit === 'ML' || l.ingredient.baseUnit === 'L' ? ['ML', 'L'] : [l.ingredient.baseUnit]).map((u) => <option key={u} value={u}>{inventoryUnits[u as keyof typeof inventoryUnits]}</option>)}
                  </select>
                </label>
                <label>بهای واحد<input name={'cost-' + l.id} dir="ltr" inputMode="decimal" defaultValue={l.expectedUnitCost} /></label>
                <label>تاریخ انقضا (اختیاری)<input name={'exp-' + l.id} type="date" /></label>
                <label>کد بچ (اختیاری)<input name={'batch-' + l.id} dir="ltr" maxLength={100} pattern="[A-Za-z0-9_.\-]*" /></label>
                <label>یادداشت<input name={'note-' + l.id} maxLength={300} /></label>
              </div>
            ))}
            <label className="full">یادداشت رسید<input name="note" maxLength={500} /></label>
            <WriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary" disabled={write.isPending}>{write.isPending ? 'در حال ثبت…' : 'ثبت دریافت'}</button>
              <button type="button" className="op-btn" onClick={() => setReceiving(false)}>انصراف</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
function addMoney(a: string, b: string): string {
  const scale = (v: string) => {
    const [w = '0', fx = ''] = v.split('.');
    return BigInt((w || '0') + fx.padEnd(2, '0').slice(0, 2));
  };
  const sum = scale(a) + scale(b);
  const whole = sum / 100n;
  const frac = (sum % 100n).toString().padStart(2, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : `${whole}`;
}
