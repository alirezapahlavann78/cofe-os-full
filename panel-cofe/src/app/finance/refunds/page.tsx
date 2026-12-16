'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Download, Check, X } from 'lucide-react';
import { type FinancePageMeta, type Paged, type RefundView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Pager } from '@/components/inventory/UI';
import { FinanceTabs, StatusLabel, Money, ConfirmDialog, FinanceWriteError } from '@/components/finance/UI';
import { downloadCsv, query, requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';
import { useBranch } from '@/lib/api/inventory';
import { formatDateFa } from '@/lib/i18n';

/** Refunds list; managers approve or reject pending ones directly with confirmation. */
export default function RefundsPage() {
  const { identity, manage } = useCafeRole();
  const { branch } = useBranch(identity);
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<null | { refund: RefundView; kind: 'approve' | 'reject' }>(null);
  const [rejectReason, setRejectReason] = useState('');

  const list = useFinance<Paged<RefundView>>(
    'finance/refunds' + query({ branchId: branch?.id, status: status === 'all' ? undefined : status, dateFrom: from, dateTo: to, page, limit: 25 }),
  );
  const write = useFinanceWrite();

  return (
    <>
      <PageHeader title="استردادها" subtitle="درخواست‌ها و استردادهای انجام‌شده — پرداخت اصلی هرگز حذف نمی‌شود" />
      <FinanceTabs />
      <div className="inv-tools">
        <select aria-label="وضعیت" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="all">همه</option>
          <option value="PENDING">در انتظار تأیید</option>
          <option value="COMPLETED">انجام‌شده</option>
          <option value="REJECTED">ردشده</option>
        </select>
        <input type="date" aria-label="از تاریخ" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        <input type="date" aria-label="تا تاریخ" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
        <button className="op-btn" onClick={() => void downloadCsv('finance/refunds/export' + query({ branchId: branch?.id, status: status === 'all' ? undefined : status, dateFrom: from, dateTo: to }), 'refunds.csv')}>
          <Download size={15} /> خروجی CSV
        </button>
      </div>
      {!list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.data.length ? (
        <EmptyState title="استردادی ثبت نشده است" />
      ) : (
        <section className="surface c-list">
          {list.data.data.map((r) => (
            <div key={r.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={'/finance/refunds/' + r.id}>
                  <bdi dir="ltr">#{(r.orderRef ?? r.orderId).slice(-8)}</bdi> · {r.reason}
                </Link>
                <small className="block">
                  از پرداخت <bdi dir="ltr">#{r.paymentId.slice(-8)}</bdi> · {r.branchName ?? '—'} · {formatDateFa(r.createdAt)}
                </small>
              </span>
              <span className="c-row">
                <StatusLabel status={r.status} map="refund" />
                <Money value={r.amount} currency={r.currency} />
                {manage && r.status === 'PENDING' && (
                  <>
                    <button className="op-btn primary" aria-label="تأیید استرداد" onClick={() => { write.reset(); setAction({ refund: r, kind: 'approve' }); }}>
                      <Check size={15} /> تأیید
                    </button>
                    <button className="op-btn" aria-label="رد استرداد" onClick={() => { write.reset(); setRejectReason(''); setAction({ refund: r, kind: 'reject' }); }}>
                      <X size={15} /> رد
                    </button>
                  </>
                )}
              </span>
            </div>
          ))}
          <Pager meta={list.data.meta as FinancePageMeta} onPage={setPage} />
        </section>
      )}

      {action && action.kind === 'approve' && (
        <ConfirmDialog
          title="تأیید استرداد"
          message={`استرداد ${action.refund.amount} به پرداخت ${action.refund.paymentId.slice(-8)} تأیید می‌شود. برای روش نقدی، شیفت صندوق باز لازم است و مبلغ به‌صورت خروجی صندوق ثبت خواهد شد.`}
          confirmLabel="تأیید و انجام استرداد"
          danger
          busy={write.isPending}
          close={() => setAction(null)}
          onConfirm={() =>
            write.mutate(
              { path: `finance/refunds/${action.refund.id}/approve`, body: { requestId: requestId() } },
              { onSuccess: () => { setAction(null); void list.refetch(); } },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}

      {action && action.kind === 'reject' && (
        <ConfirmDialog
          title="رد استرداد"
          message={`درخواست استرداد ${action.refund.amount} رد می‌شود و مبلغ آن دوباره در سقف قابل استرداد پرداخت برمی‌گردد.`}
          confirmLabel="رد درخواست"
          danger
          busy={write.isPending}
          close={() => setAction(null)}
          onConfirm={() =>
            write.mutate(
              { path: `finance/refunds/${action.refund.id}/reject`, body: { requestId: requestId(), reason: rejectReason || 'بدون دلیل' } },
              { onSuccess: () => { setAction(null); void list.refetch(); } },
            )
          }
        >
          <label>
            دلیل رد
            <input value={rejectReason} maxLength={500} onChange={(e) => setRejectReason(e.target.value)} placeholder="مثلاً: خارج از سیاست استرداد" />
          </label>
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </>
  );
}
