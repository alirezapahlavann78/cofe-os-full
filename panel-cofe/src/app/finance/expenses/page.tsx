'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Download, Plus } from 'lucide-react';
import { PAYMENT_METHODS, paymentMethodLabels, type ExpenseView, type FinancePageMeta, type Paged } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Pager, Dialog, field } from '@/components/inventory/UI';
import { FinanceTabs, StatusLabel, Money, ConfirmDialog, FinanceWriteError, todayIso, daysAgoIso } from '@/components/finance/UI';
import { downloadCsv, query, requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';
import { useBranch } from '@/lib/api/inventory';
import { formatDateFa } from '@/lib/i18n';

/** Expenses: staff file and edit pending rows; managers approve/reject with confirmation. */
export default function ExpensesPage() {
  const { identity, manage } = useCafeRole();
  const { branches, branch } = useBranch(identity);
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<undefined | null | ExpenseView>(undefined);
  const [confirming, setConfirming] = useState<null | { kind: 'approve' | 'reject'; expense: ExpenseView; reason?: string }>(null);
  const [pendingCreate, setPendingCreate] = useState<null | Record<string, string | undefined>>(null);

  const list = useFinance<Paged<ExpenseView>>(
    'finance/expenses' + query({ branchId: branch?.id, status: status === 'all' ? undefined : status, search, dateFrom: from, dateTo: to, page, limit: 25 }),
  );
  const settings = useFinance<{ categories: string[] }>('finance/settings');
  const write = useFinanceWrite();
  const categories = settings.data?.categories ?? [];

  return (
    <>
      <PageHeader title="هزینه‌ها" subtitle="ثبت، تأیید و بایگانی هزینه‌های شعبه — هزینه در ارز شعبه ثبت می‌شود">
        <button className="op-btn primary" onClick={() => { write.reset(); setEditing(null); }}>
          <Plus size={17} /> ثبت هزینه
        </button>
      </PageHeader>
      <FinanceTabs />
      <div className="inv-tools">
        <select aria-label="وضعیت" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="all">همه</option>
          <option value="PENDING">در انتظار تأیید</option>
          <option value="APPROVED">تأییدشده</option>
          <option value="REJECTED">ردشده</option>
        </select>
        <input aria-label="جستجو" placeholder="شرح یا دسته" value={search} maxLength={100} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <input type="date" aria-label="از تاریخ" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        <input type="date" aria-label="تا تاریخ" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
        <button className="op-btn" onClick={() => void downloadCsv('finance/expenses/export' + query({ branchId: branch?.id, status: status === 'all' ? undefined : status, search, dateFrom: from, dateTo: to }), 'expenses.csv')}>
          <Download size={15} /> خروجی CSV
        </button>
      </div>
      {!list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.data.length ? (
        <EmptyState title="هزینه‌ای ثبت نشده است">
          <button className="op-btn primary" onClick={() => { write.reset(); setEditing(null); }}>ثبت اولین هزینه</button>
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {list.data.data.map((x) => (
            <div key={x.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={'/finance/expenses/' + x.id}>
                  <strong>{x.description}</strong>
                </Link>
                <small className="block">
                  {x.category} · {x.branchName} · {paymentMethodLabels[x.method] ?? x.method} · {formatDateFa(x.expenseDate)}
                  {x.receiptUrl && <> · <a href={x.receiptUrl} target="_blank" rel="noreferrer">رسید</a></>}
                  {x.archived && ' · بایگانی‌شده'}
                </small>
              </span>
              <span className="c-row">
                <StatusLabel status={x.status} map="expense" />
                <Money value={x.amount} currency={x.currency} />
                {manage && x.status === 'PENDING' && (
                  <>
                    <button className="op-btn primary" onClick={() => { write.reset(); setConfirming({ kind: 'approve', expense: x }); }}>تأیید</button>
                    <button className="op-btn" onClick={() => { write.reset(); setConfirming({ kind: 'reject', expense: x, reason: '' }); }}>رد</button>
                  </>
                )}
                {!manage && x.status === 'PENDING' && x.createdBy === identity.split(':')[0] && (
                  <button className="op-btn" onClick={() => { write.reset(); setEditing(x); }}>ویرایش</button>
                )}
              </span>
            </div>
          ))}
          <Pager meta={list.data.meta as FinancePageMeta} onPage={setPage} />
        </section>
      )}

      {editing !== undefined && (
        <Dialog title={editing ? 'ویرایش هزینه' : 'ثبت هزینه'} close={() => setEditing(undefined)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const payload = {
                branchId: field(f, 'branchId') || branch?.id || '',
                category: field(f, 'category'),
                amount: field(f, 'amount'),
                expenseDate: field(f, 'expenseDate'),
                description: field(f, 'description'),
                method: field(f, 'method'),
                sessionId: field(f, 'sessionId') || undefined,
                notes: field(f, 'notes'),
                receiptUrl: field(f, 'receiptUrl'),
              };
              if (editing) {
                write.mutate(
                  { path: 'finance/expenses/' + editing.id, method: 'PUT', body: { requestId: requestId(), ...payload } },
                  { onSuccess: () => setEditing(undefined) },
                );
              } else {
                // New expenses are financial records — confirm before the write.
                setEditing(undefined);
                setPendingCreate(payload);
              }
            }}
          >
            <label>
              شعبه
              <select name="branchId" defaultValue={editing?.branchId ?? branch?.id ?? ''}>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label>
              دسته هزینه
              <select name="category" defaultValue={editing?.category ?? categories[0] ?? 'OTHER'}>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label>
              مبلغ (ارز شعبه)
              <input name="amount" required inputMode="decimal" pattern="\d{1,9}(\.\d{1,4})?" placeholder="0.00" defaultValue={editing?.amount ?? ''} />
            </label>
            <label>
              تاریخ
              <input name="expenseDate" type="date" required defaultValue={editing ? editing.expenseDate.slice(0, 10) : todayIso()} max={daysAgoIso(0)} />
            </label>
            <label className="full">
              شرح
              <input name="description" required maxLength={300} defaultValue={editing?.description ?? ''} />
            </label>
            <label>
              روش پرداخت
              <select name="method" defaultValue={editing?.method ?? 'CASH'}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{paymentMethodLabels[m] ?? m}</option>)}
              </select>
            </label>
            <label>
              شیفت صندوق (نقدی)
              <input name="sessionId" dir="ltr" placeholder="اختیاری" defaultValue={editing?.sessionId ?? ''} />
            </label>
            <label className="full">
              رسید (لینک https)
              <input name="receiptUrl" dir="ltr" maxLength={1000} pattern="(^$|https://.*)" defaultValue={editing?.receiptUrl ?? ''} />
            </label>
            <label className="full">
              یادداشت
              <input name="notes" maxLength={1000} defaultValue={editing?.notes ?? ''} />
            </label>
            <p className="full">هزینه در ارز شعبه ثبت می‌شود؛ بدون تبدیل ارز. پرداخت نقدی هنگام تأیید مدیر از شیفت صندوق کم می‌شود.</p>
            <FinanceWriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary" disabled={write.isPending}>{write.isPending ? 'در حال ذخیره…' : 'ذخیره'}</button>
              <button type="button" className="op-btn" onClick={() => setEditing(undefined)}>انصراف</button>
            </div>
          </form>
        </Dialog>
      )}

      {pendingCreate && (
        <ConfirmDialog
          title="تأیید ثبت هزینه"
          message={`هزینه «${pendingCreate.description}» به مبلغ ${pendingCreate.amount} (${pendingCreate.category}) ثبت می‌شود و تا تأیید مدیر در وضعیت «در انتظار» می‌ماند.`}
          confirmLabel="ثبت هزینه"
          busy={write.isPending}
          close={() => setPendingCreate(null)}
          onConfirm={() =>
            write.mutate(
              { path: 'finance/expenses', body: { requestId: requestId(), ...pendingCreate } },
              { onSuccess: () => { setPendingCreate(null); setEditing(undefined); void list.refetch(); } },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}

      {confirming && confirming.kind === 'approve' && (
        <ConfirmDialog
          title="تأیید هزینه"
          message={`هزینه «${confirming.expense.description}» به مبلغ ${confirming.expense.amount} تأیید می‌شود${confirming.expense.method === 'CASH' ? '؛ برای نقدی مبلغ از شیفت صندوق باز کسر خواهد شد' : ''}.`}
          confirmLabel="تأیید هزینه"
          busy={write.isPending}
          close={() => setConfirming(null)}
          onConfirm={() =>
            write.mutate(
              { path: `finance/expenses/${confirming.expense.id}/approve`, body: { requestId: requestId() } },
              { onSuccess: () => { setConfirming(null); void list.refetch(); } },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}

      {confirming && confirming.kind === 'reject' && (
        <ConfirmDialog
          title="رد هزینه"
          message={`هزینه «${confirming.expense.description}» رد می‌شود و در گزارش‌ها به‌عنوان ردشده می‌ماند (حذف نمی‌شود).`}
          confirmLabel="رد هزینه"
          danger
          busy={write.isPending}
          close={() => setConfirming(null)}
          onConfirm={() =>
            write.mutate(
              { path: `finance/expenses/${confirming.expense.id}/reject`, body: { requestId: requestId(), reason: confirming.reason || 'بدون دلیل' } },
              { onSuccess: () => { setConfirming(null); void list.refetch(); } },
            )
          }
        >
          <label>
            دلیل رد
            <input value={confirming.reason ?? ''} maxLength={500} onChange={(e) => setConfirming({ ...confirming, reason: e.target.value })} />
          </label>
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </>
  );
}
