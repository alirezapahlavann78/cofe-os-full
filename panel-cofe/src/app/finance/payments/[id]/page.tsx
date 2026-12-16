'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { PAYMENT_METHODS, paymentMethodLabels, type PaymentView, type RefundView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader } from '@/components/orders/OrderViews';
import { Load, field } from '@/components/inventory/UI';
import { FinanceTabs, StatusLabel, Money, ConfirmDialog, FinanceWriteError, KV } from '@/components/finance/UI';
import { requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';
import { formatDateFa } from '@/lib/i18n';

/** Payment detail with its refund history and (for managers) a confirmed refund request. */
export default function PaymentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { manage } = useCafeRole();
  const payment = useFinance<PaymentView>('finance/payments/' + id);
  const refunds = useFinance<{ data: RefundView[] }>('finance/refunds?limit=50');
  const write = useFinanceWrite();
  const [refundFor, setRefundFor] = useState<null | PaymentView>(null);
  const [confirm, setConfirm] = useState<null | { amount: string; reason: string; method: string }>(null);

  const mine = (refunds.data?.data ?? []).filter((r) => r.paymentId === id);

  return (
    <>
      <PageHeader
        title={<><bdi dir="ltr">پرداخت {id.slice(-8)}</bdi></>}
        subtitle={payment.data ? formatDateFa(payment.data.createdAt) : undefined}
      >
        <Link className="op-btn" href="/finance/payments">بازگشت</Link>
      </PageHeader>
      <FinanceTabs />
      {!payment.isSuccess ? (
        <Load query={payment} />
      ) : (
        <div className="detail-grid">
          <section className="surface padded">
            <h2>جزئیات پرداخت</h2>
            <KV label="وضعیت"><StatusLabel status={payment.data.status} /></KV>
            <KV label="مبلغ"><Money value={payment.data.amount} currency={payment.data.currency} /></KV>
            <KV label="روش"><StatusLabel status={payment.data.method} map="method" /></KV>
            <KV label="سفارش">
              <Link href={'/orders/' + payment.data.orderId}><bdi dir="ltr">#{payment.data.orderRef?.slice(-8)}</bdi></Link>
            </KV>
            <KV label="شعبه">{payment.data.branchName ?? '—'}</KV>
            <KV label="صندوق‌دار">{payment.data.cashierName ?? payment.data.cashierId}</KV>
            <KV label="مرجع">{payment.data.reference || '—'}</KV>
            <KV label="یادداشت">{payment.data.note || '—'}</KV>
            <KV label="تاریخ ثبت">{formatDateFa(payment.data.createdAt)}</KV>
            {Number(payment.data.refundTotal) > 0 && (
              <KV label="جمع استردادشده"><Money value={payment.data.refundTotal} currency={payment.data.currency} /></KV>
            )}
            {payment.data.sessionId && <KV label="شیفت صندوق"><bdi dir="ltr">{payment.data.sessionId.slice(-8)}</bdi></KV>}
          </section>

          <section className="surface padded">
            <h2>سوابق استرداد</h2>
            {!mine.length ? (
              <p>استردادی برای این پرداخت ثبت نشده است.</p>
            ) : (
              mine.map((r) => (
                <div key={r.id} className="detail-line" style={{ justifyContent: 'space-between' }}>
                  <span>
                    <StatusLabel status={r.status} map="refund" /> {r.reason}
                    <small className="block">{formatDateFa(r.createdAt)}</small>
                  </span>
                  <Money value={r.amount} currency={r.currency} />
                </div>
              ))
            )}
            {manage && ['COMPLETED', 'PARTIALLY_REFUNDED'].includes(payment.data.status) && (
              <div className="c-row" style={{ marginTop: 12 }}>
                <button className="op-btn danger" onClick={() => { write.reset(); setRefundFor(payment.data!); }}>
                  درخواست استرداد
                </button>
              </div>
            )}
            {!manage && <p className="small">استرداد فقط با تأیید مدیر ثبت می‌شود.</p>}
          </section>
        </div>
      )}

      {refundFor && (
        <div className="surface padded" style={{ marginTop: 16 }}>
          <h2>درخواست استرداد از پرداخت</h2>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setConfirm({ amount: field(f, 'amount'), reason: field(f, 'reason'), method: field(f, 'method') });
            }}
          >
            <label>
              مبلغ استرداد
              <input name="amount" required inputMode="decimal" pattern="\d{1,9}(\.\d{1,4})?" placeholder="0.00" />
            </label>
            <label>
              روش بازگشت
              <select name="method" defaultValue={refundFor.method}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{paymentMethodLabels[m] ?? m}</option>)}
              </select>
            </label>
            <label className="full">
              دلیل
              <input name="reason" required maxLength={500} placeholder="مثلاً: اشتباه در سفارش" />
            </label>
            <p className="full">استرداد در ابتدا «در انتظار تأیید» است و پس از تأیید مدیر، مبلغ به صندوق/درگاه برمی‌گردد. پرداخت اصلی هرگز حذف نمی‌شود.</p>
            <FinanceWriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn danger">بررسی و تأیید</button>
              <button type="button" className="op-btn" onClick={() => setRefundFor(null)}>انصراف</button>
            </div>
          </form>
        </div>
      )}

      {confirm && refundFor && (
        <ConfirmDialog
          title="تأیید درخواست استرداد"
          message={`استرداد ${confirm.amount} از پرداخت ${refundFor.amount} با روش ${paymentMethodLabels[confirm.method] ?? confirm.method} و دلیل «${confirm.reason}» ثبت می‌شود و پس از تأیید مدیر انجام خواهد شد.`}
          confirmLabel="ثبت درخواست استرداد"
          danger
          busy={write.isPending}
          close={() => setConfirm(null)}
          onConfirm={() =>
            write.mutate(
              { path: 'finance/refunds', body: { requestId: requestId(), paymentId: refundFor.id, amount: confirm.amount, reason: confirm.reason, method: confirm.method } },
              { onSuccess: () => { setConfirm(null); setRefundFor(null); void refunds.refetch(); void payment.refetch(); } },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </>
  );
}
