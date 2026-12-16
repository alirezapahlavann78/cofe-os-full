'use client';
import { useState } from 'react';
import Link from 'next/link';
import { PAYMENT_METHODS, paymentMethodLabels, orderPaymentStatusLabels, type OrderPaymentsView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { Load, Dialog, field } from '@/components/inventory/UI';
import { StatusLabel, Money, ConfirmDialog, FinanceWriteError, toFa } from '@/components/finance/UI';
import { requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';

/**
 * Payment state and recording for one order — shown on the order detail page (and from POS
 * via its receipt link). Split payments = several recordings against the same order; the
 * backend recomputes PAID/outstanding and rejects overpayment.
 */
export function OrderPaymentPanel({ orderId, currency }: { orderId: string; currency: string }) {
  const { manage } = useCafeRole();
  const state = useFinance<OrderPaymentsView>(`orders/${orderId}/payments`);
  const write = useFinanceWrite();
  const [recording, setRecording] = useState<null | Record<string, string>>(null);
  const [confirming, setConfirming] = useState<null | { method: string; amount: string; sessionId?: string; reference: string; note: string }>(null);

  const openSessions = useFinance<{ data: { id: string; registerName: string | null; status: string }[] }>(
    recording && recording.method === 'CASH' ? 'finance/cash-registers/sessions?status=OPEN&limit=50' : null,
  );

  return (
    <section className="surface padded" style={{ marginTop: 16 }}>
      <div className="c-row spread">
        <h2>پرداخت سفارش</h2>
        {state.data && <StatusLabel status={state.data.paymentStatus} map="orderPayment" />}
      </div>
      {!state.isSuccess ? (
        <Load query={state} />
      ) : (
        <>
          <div className="c-row" style={{ flexWrap: 'wrap', gap: 16 }}>
            <span>مبلغ سفارش: <Money value={state.data.total} currency={currency} /></span>
            <span>پرداخت‌شده: <Money value={state.data.paidAmount} currency={currency} /></span>
            <span>مستردشده: <Money value={state.data.refundedAmount} currency={currency} /></span>
            <b>باقی‌مانده: <Money value={state.data.outstanding} currency={currency} /></b>
          </div>

          {state.data.payments.length > 0 && (
            <table style={{ marginTop: 10 }}>
              <thead>
                <tr><th>مبلغ</th><th>روش</th><th>وضعیت</th><th>صندوق‌دار</th><th>تاریخ</th><th></th></tr>
              </thead>
              <tbody>
                {state.data.payments.map((p) => (
                  <tr key={p.id}>
                    <td><Money value={p.amount} currency={p.currency} /></td>
                    <td><StatusLabel status={p.method} map="method" /></td>
                    <td><StatusLabel status={p.status} /></td>
                    <td>{p.cashierName ?? '—'}</td>
                    <td>{p.createdAt.slice(0, 10)}</td>
                    <td>
                      <Link href={'/finance/payments/' + p.id}>جزئیات</Link>
                      {manage && ['COMPLETED', 'PARTIALLY_REFUNDED'].includes(p.status) && (
                        <> · <Link href={'/finance/payments/' + p.id}>درخواست استرداد</Link></>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="c-row" style={{ marginTop: 12 }}>
            <button className="op-btn primary" onClick={() => { write.reset(); setRecording({ method: 'CASH', amount: '' }); }}>
              ثبت پرداخت (تقسیمی مجاز)
            </button>
            <Link className="op-btn" href={'/finance/payments?orderId=' + orderId}>همه پرداخت‌های این سفارش</Link>
          </div>
          <p className="small">پرداخت نقدی نیازمند شیفت باز صندوق است؛ پرداخت بیش از باقی‌مانده ثبت نمی‌شود.</p>
        </>
      )}

      {recording && (
        <Dialog title="ثبت پرداخت سفارش" close={() => setRecording(null)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const method = field(f, 'method');
              setConfirming({
                method,
                amount: field(f, 'amount'),
                sessionId: method === 'CASH' ? field(f, 'sessionId') || undefined : undefined,
                reference: field(f, 'reference'),
                note: field(f, 'note'),
              });
            }}
          >
            <label>
              روش پرداخت
              <select name="method" defaultValue="CASH" onChange={(e) => setRecording({ ...recording, method: e.target.value })}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{paymentMethodLabels[m] ?? m}</option>)}
              </select>
            </label>
            <label>
              مبلغ
              <input name="amount" required inputMode="decimal" pattern="\d{1,9}(\.\d{1,4})?" placeholder="0.00" />
            </label>
            {recording.method === 'CASH' && (
              <label className="full">
                شیفت صندوق باز
                <select name="sessionId" defaultValue="">
                  <option value="">— انتخاب کنید —</option>
                  {(openSessions.data?.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.registerName ?? s.id}</option>)}
                </select>
              </label>
            )}
            <label>
              مرجع
              <input name="reference" maxLength={300} />
            </label>
            <label>
              یادداشت
              <input name="note" maxLength={500} />
            </label>
            <div className="full c-row">
              <button type="submit" className="op-btn primary">بررسی و تأیید</button>
              <button type="button" className="op-btn" onClick={() => setRecording(null)}>انصراف</button>
            </div>
          </form>
        </Dialog>
      )}

      {confirming && (
        <ConfirmDialog
          title="تأیید ثبت پرداخت"
          message={`پرداخت ${confirming.amount} با روش ${paymentMethodLabels[confirming.method] ?? confirming.method} روی این سفارش ثبت می‌شود. وضعیت پرداخت سفارش خودکار به‌روز می‌شود.`}
          confirmLabel="ثبت پرداخت"
          busy={write.isPending}
          close={() => setConfirming(null)}
          onConfirm={() =>
            write.mutate(
              { path: 'finance/payments', body: { requestId: requestId(), orderId, ...confirming } },
              {
                onSuccess: () => {
                  setConfirming(null);
                  setRecording(null);
                  void state.refetch();
                },
              },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </section>
  );
}

/** Compact KPI strip used on the order detail header (payment state at a glance). */
export function OrderPaymentBadge({ status }: { status: string }) {
  const label = orderPaymentStatusLabels[status as keyof typeof orderPaymentStatusLabels] ?? status;
  return <span className="pill">{label} {toFa('')}</span>;
}
