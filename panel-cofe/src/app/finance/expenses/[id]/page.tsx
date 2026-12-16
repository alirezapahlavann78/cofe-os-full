'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { paymentMethodLabels, type ExpenseView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader } from '@/components/orders/OrderViews';
import { Load } from '@/components/inventory/UI';
import { FinanceTabs, StatusLabel, Money, ConfirmDialog, FinanceWriteError, KV } from '@/components/finance/UI';
import { requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';
import { formatDateFa } from '@/lib/i18n';

/** Expense detail with approval history and archive (manager) actions. */
export default function ExpenseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { manage } = useCafeRole();
  const expense = useFinance<ExpenseView>('finance/expenses/' + id);
  const write = useFinanceWrite();
  const [action, setAction] = useState<null | 'approve' | 'reject' | 'archive' | 'unarchive'>(null);
  const [reason, setReason] = useState('');

  const x = expense.data;
  const managerActions = manage && x && x.status === 'PENDING';

  return (
    <>
      <PageHeader
        title={<>هزینه <bdi dir="ltr">#{id.slice(-8)}</bdi></>}
        subtitle={x ? x.description : undefined}
      >
        <Link className="op-btn" href="/finance/expenses">بازگشت</Link>
      </PageHeader>
      <FinanceTabs />
      {!expense.isSuccess || !x ? (
        <Load query={expense} />
      ) : (
        <div className="detail-grid">
          <section className="surface padded">
            <h2>جزئیات هزینه</h2>
            <KV label="وضعیت"><StatusLabel status={x.status} map="expense" /></KV>
            <KV label="مبلغ"><Money value={x.amount} currency={x.currency} /></KV>
            <KV label="دسته">{x.category}</KV>
            <KV label="شعبه">{x.branchName ?? '—'}</KV>
            <KV label="تاریخ هزینه">{formatDateFa(x.expenseDate)}</KV>
            <KV label="روش پرداخت">{paymentMethodLabels[x.method] ?? x.method}</KV>
            <KV label="ثبت‌کننده">{x.createdByName ?? x.createdBy}</KV>
            {x.approvedBy && <KV label="تأییدکننده">{x.approvedByName ?? x.approvedBy} · {formatDateFa(x.approvedAt!)}</KV>}
            {x.rejectReason && <KV label="دلیل رد">{x.rejectReason}</KV>}
            {x.notes && <KV label="یادداشت">{x.notes}</KV>}
            {x.receiptUrl && <KV label="رسید"><a href={x.receiptUrl} target="_blank" rel="noreferrer">مشاهده رسید</a></KV>}
            {x.archived && <KV label="بایگانی">{formatDateFa(x.archivedAt!)}</KV>}
          </section>

          <section className="surface padded">
            <h2>اقدامات</h2>
            {managerActions && (
              <div className="c-row">
                <button className="op-btn primary" onClick={() => { write.reset(); setAction('approve'); }}>تأیید هزینه</button>
                <button className="op-btn danger" onClick={() => { write.reset(); setReason(''); setAction('reject'); }}>رد</button>
              </div>
            )}
            {manage && x.status !== 'PENDING' && (
              <div className="c-row" style={{ marginTop: 8 }}>
                <button className="op-btn" onClick={() => { write.reset(); setAction(x.archived ? 'unarchive' : 'archive'); }}>
                  {x.archived ? 'بازگردانی از بایگانی' : 'بایگانی'}
                </button>
              </div>
            )}
            <p style={{ marginTop: 10 }}>
              {x.status === 'PENDING' && 'تا زمان تأیید، ثبت‌کننده یا مدیر می‌تواند هزینه را ویرایش کند.'}
              {x.status === 'APPROVED' && 'هزینه تأییدشده حذف نمی‌شود؛ فقط بایگانی می‌شود و در گزارش‌ها می‌ماند.'}
              {x.status === 'REJECTED' && 'هزینه ردشده در سوابق باقی می‌ماند.'}
            </p>
            {!manage && <p>تأیید/رد/بایگانی فقط برای مدیر فعال است.</p>}
          </section>
        </div>
      )}

      {action === 'approve' && x && (
        <ConfirmDialog
          title="تأیید هزینه"
          message={`هزینه «${x.description}» به مبلغ ${x.amount} تأیید می‌شود${x.method === 'CASH' ? '؛ برای نقدی مبلغ از شیفت صندوق باز کسر خواهد شد' : ''}.`}
          confirmLabel="تأیید"
          busy={write.isPending}
          close={() => setAction(null)}
          onConfirm={() => write.mutate({ path: `finance/expenses/${id}/approve`, body: { requestId: requestId() } }, { onSuccess: () => { setAction(null); void expense.refetch(); } })}
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}

      {action === 'reject' && x && (
        <ConfirmDialog
          title="رد هزینه"
          message={`هزینه «${x.description}» رد می‌شود و حذف نخواهد شد.`}
          confirmLabel="رد"
          danger
          busy={write.isPending}
          close={() => setAction(null)}
          onConfirm={() => write.mutate({ path: `finance/expenses/${id}/reject`, body: { requestId: requestId(), reason: reason || 'بدون دلیل' } }, { onSuccess: () => { setAction(null); void expense.refetch(); } })}
        >
          <label>
            دلیل رد
            <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </label>
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}

      {(action === 'archive' || action === 'unarchive') && x && (
        <ConfirmDialog
          title={action === 'archive' ? 'بایگانی هزینه' : 'بازگردانی هزینه'}
          message={
            action === 'archive'
              ? 'هزینه بایگانی می‌شود و از فهرست فعال پنهان می‌شود؛ سابقه و گزارش‌ها حفظ می‌شوند.'
              : 'هزینه به فهرست فعال برمی‌گردد.'
          }
          confirmLabel={action === 'archive' ? 'بایگانی' : 'بازگردانی'}
          busy={write.isPending}
          close={() => setAction(null)}
          onConfirm={() => write.mutate({ path: `finance/expenses/${id}/archive`, method: 'PATCH', body: { archived: action === 'archive' } }, { onSuccess: () => { setAction(null); void expense.refetch(); } })}
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </>
  );
}
