'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { RefundView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader } from '@/components/orders/OrderViews';
import { Load } from '@/components/inventory/UI';
import { FinanceTabs, StatusLabel, Money, ConfirmDialog, FinanceWriteError, KV } from '@/components/finance/UI';
import { requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';
import { formatDateFa } from '@/lib/i18n';

/** Refund detail: full audit trail plus manager approve/reject with confirmation. */
export default function RefundDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { manage } = useCafeRole();
  const refund = useFinance<RefundView>('finance/refunds/' + id);
  const write = useFinanceWrite();
  const [action, setAction] = useState<null | 'approve' | 'reject'>(null);
  const [reason, setReason] = useState('');

  return (
    <>
      <PageHeader
        title={<>استرداد <bdi dir="ltr">#{id.slice(-8)}</bdi></>}
        subtitle={refund.data ? formatDateFa(refund.data.createdAt) : undefined}
      >
        <Link className="op-btn" href="/finance/refunds">بازگشت</Link>
      </PageHeader>
      <FinanceTabs />
      {!refund.isSuccess ? (
        <Load query={refund} />
      ) : (
        <div className="detail-grid">
          <section className="surface padded">
            <h2>جزئیات استرداد</h2>
            <KV label="وضعیت"><StatusLabel status={refund.data.status} map="refund" /></KV>
            <KV label="مبلغ"><Money value={refund.data.amount} currency={refund.data.currency} /></KV>
            <KV label="پرداخت مبدأ">
              <Link href={'/finance/payments/' + refund.data.paymentId}>
                <bdi dir="ltr">#{refund.data.paymentId.slice(-8)}</bdi> (کل <Money value={refund.data.paymentAmount} currency={refund.data.currency} />)
              </Link>
            </KV>
            <KV label="سفارش">
              <Link href={'/orders/' + refund.data.orderId}><bdi dir="ltr">#{(refund.data.orderRef ?? refund.data.orderId).slice(-8)}</bdi></Link>
            </KV>
            <KV label="بازگشت با">{refund.data.method}</KV>
            <KV label="دلیل">{refund.data.reason}</KV>
            {refund.data.reference && <KV label="مرجع">{refund.data.reference}</KV>}
            <KV label="ثبت‌کننده"><bdi dir="ltr">{refund.data.createdBy}</bdi></KV>
            {refund.data.approvedBy && <KV label="تأییدکننده"><bdi dir="ltr">{refund.data.approvedBy}</bdi></KV>}
            {refund.data.approvedAt && <KV label="زمان تأیید">{formatDateFa(refund.data.approvedAt)}</KV>}
            {refund.data.rejectReason && <KV label="دلیل رد">{refund.data.rejectReason}</KV>}
          </section>

          <section className="surface padded">
            <h2>اقدام</h2>
            <p>
              استردادِ تکمیل‌شده به‌صورت سند جبرانی (خروجی صندوق برای نقدی) ثبت می‌شود؛ پرداخت اصلی و سوابق قبلی دست‌نخورده می‌مانند.
            </p>
            {manage && refund.data.status === 'PENDING' && (
              <div className="c-row">
                <button className="op-btn primary" onClick={() => { write.reset(); setAction('approve'); }}>تأیید استرداد</button>
                <button className="op-btn danger" onClick={() => { write.reset(); setReason(''); setAction('reject'); }}>رد درخواست</button>
              </div>
            )}
            {!manage && <p>تأیید/رد استرداد فقط برای مدیر فعال است.</p>}
          </section>
        </div>
      )}

      {action === 'approve' && refund.data && (
        <ConfirmDialog
          title="تأیید استرداد"
          message={`مبلغ ${refund.data.amount} به پرداخت ${refund.data.paymentId.slice(-8)} بازمی‌گردد${refund.data.method === 'CASH' ? '؛ برای نقدی شیفت صندوق باز لازم است و خروجی صندوق ثبت می‌شود' : ''}.`}
          confirmLabel="تأیید و انجام"
          danger
          busy={write.isPending}
          close={() => setAction(null)}
          onConfirm={() =>
            write.mutate(
              { path: `finance/refunds/${id}/approve`, body: { requestId: requestId() } },
              { onSuccess: () => { setAction(null); void refund.refetch(); } },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}

      {action === 'reject' && refund.data && (
        <ConfirmDialog
          title="رد استرداد"
          message={`استرداد ${refund.data.amount} رد می‌شود و دوباره در سقف قابل استرداد پرداخت برمی‌گردد.`}
          confirmLabel="رد"
          danger
          busy={write.isPending}
          close={() => setAction(null)}
          onConfirm={() =>
            write.mutate(
              { path: `finance/refunds/${id}/reject`, body: { requestId: requestId(), reason: reason || 'بدون دلیل' } },
              { onSuccess: () => { setAction(null); void refund.refetch(); } },
            )
          }
        >
          <label>
            دلیل رد
            <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </label>
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </>
  );
}
