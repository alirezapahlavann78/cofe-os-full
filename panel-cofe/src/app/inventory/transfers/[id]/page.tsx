'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { inventoryUnits, transferStatusLabels, type StockTransfer } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader } from '@/components/orders/OrderViews';
import { Tabs, Load, WriteError, Dialog, field } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite, requestId } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';

const FLOW = ['PENDING', 'APPROVED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED'];
export default function TransferDetails() {
  const { id } = useParams<{ id: string }>();
  const { manage, role } = useCafeRole();
  const tr = useInventory<StockTransfer>('inventory/transfers/' + id);
  const write = useInventoryWrite();
  const [receiving, setReceiving] = useState(false);
  const t = tr.data;
  const canReceive = ['CAFE_OWNER', 'CAFE_MANAGER', 'BARISTA', 'CAFE_STAFF'].includes(role);
  const remaining = (l: { baseQuantity: string; receivedBase: string }) => Number(l.baseQuantity) - Number(l.receivedBase);
  const act = (action: 'approve' | 'reject' | 'dispatch' | 'cancel') => {
    const confirmText: Record<string, string> = {
      approve: 'انتقال تأیید می‌شود و آماده ارسال می‌شود. ادامه می‌دهید؟',
      reject: 'انتقال رد می‌شود. ادامه می‌دهید؟',
      dispatch: 'با ارسال، موجودی از شعبه مبدأ کسر و به‌عنوان «در مسیر» در مقصد ثبت می‌شود. ادامه می‌دهید؟',
      cancel: 'انتقال لغو می‌شود. ادامه می‌دهید؟',
    };
    if (!confirm(confirmText[action])) return;
    write.mutate({ path: 'inventory/transfers/' + id + '/' + action, body: { requestId: requestId(), reason: '' } });
  };
  if (!tr.isSuccess || !t) return (<><PageHeader title="انتقال" /><Tabs /><Load query={tr} /></>);
  const stepIndex = FLOW.indexOf(t.status);
  return (
    <>
      <PageHeader title={`انتقال ${t.number}`} subtitle={`${t.fromBranch.name} → ${t.toBranch.name}`} />
      <Tabs />
      <p><Link href="/inventory/transfers" className="back-link"><ArrowRight size={15} /> بازگشت به انتقال‌ها</Link></p>
      <ol className="inv-steps" aria-label="مراحل انتقال">
        {FLOW.map((s, i) => (
          <li key={s} className={stepIndex > i || t.status === 'RECEIVED' ? 'done' : ''} aria-current={t.status === s ? 'step' : undefined}>{transferStatusLabels[s]}</li>
        ))}
        {['REJECTED', 'CANCELLED', 'CLOSED'].includes(t.status) && <li className="done">{transferStatusLabels[t.status]}</li>}
      </ol>
      <section className="surface inv-kv">
        <div><small>وضعیت</small><dd><span className={`inv-badge ${t.status}`}>{transferStatusLabels[t.status] ?? t.status}</span></dd></div>
        <div><small>مبدأ</small><dd>{t.fromBranch.name}</dd></div>
        <div><small>مقصد</small><dd>{t.toBranch.name}</dd></div>
        <div><small>ایجاد</small><dd>{formatDateFa(t.createdAt)}</dd></div>
        <div><small>تأیید</small><dd>{t.approvedAt ? formatDateFa(t.approvedAt) : '—'}</dd></div>
        <div><small>ارسال</small><dd>{t.dispatchedAt ? formatDateFa(t.dispatchedAt) : '—'}</dd></div>
        <div><small>دریافت</small><dd>{t.receivedAt ? formatDateFa(t.receivedAt) : '—'}</dd></div>
        <div><small>یادداشت</small><dd>{t.notes || '—'}</dd></div>
        {t.rejectReason && <div><small>دلیل رد</small><dd>{t.rejectReason}</dd></div>}
        {t.cancelReason && <div><small>دلیل لغو</small><dd>{t.cancelReason}</dd></div>}
      </section>
      <div className="inv-tools">
        {t.status === 'PENDING' && manage && <button className="op-btn primary" disabled={write.isPending} onClick={() => act('approve')}>تأیید انتقال</button>}
        {t.status === 'PENDING' && manage && <button className="op-btn danger" disabled={write.isPending} onClick={() => act('reject')}>رد انتقال</button>}
        {t.status === 'APPROVED' && manage && <button className="op-btn primary" disabled={write.isPending} onClick={() => act('dispatch')}>ارسال از مبدأ</button>}
        {['PENDING', 'APPROVED'].includes(t.status) && manage && <button className="op-btn danger" disabled={write.isPending} onClick={() => act('cancel')}>لغو انتقال</button>}
        {['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(t.status) && canReceive && <button className="op-btn primary" onClick={() => { write.reset(); setReceiving(true); }}>دریافت در مقصد</button>}
        {t.status === 'PARTIALLY_RECEIVED' && manage && (
          <button className="op-btn danger" disabled={write.isPending} onClick={() => {
            if (!confirm('انتقال با کسری بسته می‌شود و مبلغ باقی‌مانده «در مسیر» صفر و مغایرت ثبت می‌شود. ادامه می‌دهید؟')) return;
            write.mutate({ path: 'inventory/transfers/' + id + '/close', body: { requestId: requestId(), reason: prompt('دلیل کسری را وارد کنید') ?? '' } });
          }}>بستن با کسری</button>
        )}
      </div>
      <WriteError error={write.error} />
      <h2>ردیف‌های انتقال</h2>
      <section className="surface inv-table-wrap">
        <table className="ops-table">
          <thead><tr><th>ماده</th><th>مقدار</th><th>معادل پایه</th><th>دریافت‌شده</th><th>باقی‌مانده</th><th>بهای واحد ثبت‌شده</th><th>یادداشت</th></tr></thead>
          <tbody>
            {t.lines.map((l) => (
              <tr key={l.id}>
                <td><strong>{l.ingredient.name}</strong><small className="block">{l.ingredient.code}</small></td>
                <td dir="ltr">{toFa(l.quantity)} {inventoryUnits[l.unit]}</td>
                <td dir="ltr">{toFa(l.baseQuantity)} {inventoryUnits[l.ingredient.baseUnit]}</td>
                <td dir="ltr">{toFa(l.receivedBase)}</td>
                <td dir="ltr">{toFa(Math.max(0, remaining(l)).toString())}</td>
                <td>{Number(l.unitCost) > 0 ? formatMoney(l.unitCost, t.fromBranch.currency ?? 'IRT') : 'نامشخص'}</td>
                <td>{l.note || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {!!t.receipts?.length && (
        <>
          <h2>رسیدهای مقصد</h2>
          <section className="surface c-list">
            {t.receipts.map((r) => (
              <div key={r.id} style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
                <strong>رسید {formatDateFa(r.createdAt)}</strong>
                <small className="block">{r.lines.map((l) => `${l.ingredient.name}: ${toFa(l.baseQuantity)}`).join(' · ')}{r.note ? ' · ' + r.note : ''}</small>
              </div>
            ))}
          </section>
        </>
      )}
      <p><small>کالای «در مسیر» در مقصد جزو موجودی قابل استفاده نیست و تا زمان دریافت در موجودی مقصد شمرده نمی‌شود؛ خروج از مبدأ در همان لحظه ارسال از موجودی مبدأ کسر شده است.</small></p>
      {receiving && canReceive && (
        <Dialog title="دریافت انتقال در مقصد" close={() => setReceiving(false)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const lines: { lineId: string; quantity: string; note: string }[] = [];
              const errors: string[] = [];
              t.lines.forEach((l, idx) => {
                const qty = field(f, 'qty-' + l.id);
                if (!qty) return;
                if (!/^\d{1,12}(\.\d{1,4})?$/.test(qty)) { errors.push(`مقدار ردیف ${idx + 1} معتبر نیست`); return; }
                if (Number(qty) > remaining(l) + 1e-9) { errors.push(`مقدار ردیف ${idx + 1} از باقی‌مانده بیشتر است`); return; }
                lines.push({ lineId: l.id, quantity: qty, note: field(f, 'note-' + l.id) });
              });
              if (!lines.length) { alert('حداقل مقدار یک ردیف را وارد کنید.'); return; }
              if (errors.length) { alert(errors.join('\n')); return; }
              if (!confirm('دریافت انتقال موجودی مقصد را افزایش می‌دهد و بچ جدید می‌سازد. ادامه می‌دهید؟')) return;
              write.mutate(
                { path: 'inventory/transfers/' + id + '/receive', body: { requestId: requestId(), note: field(f, 'note'), lines } },
                { onSuccess: () => setReceiving(false) },
              );
            }}
          >
            <p className="full c-error" role="note"><small>مقادیر به واحد پایه هر ماده هستند.</small></p>
            {t.lines.map((l) => (
              <div className="inv-line full" key={l.id}>
                <strong className="full">{l.ingredient.name} · باقی‌مانده <bdi dir="ltr">{toFa(Math.max(0, remaining(l)).toString())} {inventoryUnits[l.ingredient.baseUnit]}</bdi></strong>
                <label>مقدار دریافت (واحد پایه)<input name={'qty-' + l.id} dir="ltr" inputMode="decimal" placeholder={String(Math.max(0, remaining(l)))} /></label>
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
