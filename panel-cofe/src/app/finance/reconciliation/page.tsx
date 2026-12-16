'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Download, Plus } from 'lucide-react';
import { type FinancePageMeta, type Paged, type ReconciliationView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Pager, Dialog, field } from '@/components/inventory/UI';
import { FinanceTabs, StatusLabel, Money, ConfirmDialog, FinanceWriteError, todayIso } from '@/components/finance/UI';
import { downloadCsv, query, requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';
import { useBranch } from '@/lib/api/inventory';

/** Reconciliation runs per branch/day: managers create immutable snapshots with confirmation. */
export default function ReconciliationPage() {
  const { identity, manage } = useCafeRole();
  const { branch } = useBranch(identity);
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState<undefined | null>(undefined);
  const [confirming, setConfirming] = useState<null | { date: string; note: string }>(null);

  const list = useFinance<Paged<ReconciliationView>>(
    'finance/reconciliation' + query({ branchId: branch?.id, status: status === 'all' ? undefined : status, dateFrom: from, dateTo: to, page, limit: 25 }),
  );
  const write = useFinanceWrite();

  return (
    <>
      <PageHeader title="مغایرت‌گیری" subtitle="مقایسه پرداخت‌ها، استردادها، هزینه‌ها و تراز صندوق هر روز — اسناد تغییرناپذیر">
        {manage && (
          <button className="op-btn primary" onClick={() => { write.reset(); setCreating(null); }}>
            <Plus size={17} /> محاسبه امروز
          </button>
        )}
      </PageHeader>
      <FinanceTabs />
      <div className="inv-tools">
        <select aria-label="وضعیت" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="all">همه</option>
          <option value="BALANCED">مطابق</option>
          <option value="DISCREPANCY">دارای مغایرت</option>
          <option value="RESOLVED">تسویه‌شده</option>
        </select>
        <input type="date" aria-label="از تاریخ" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        <input type="date" aria-label="تا تاریخ" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
        <button className="op-btn" onClick={() => void downloadCsv('finance/reconciliation/export' + query({ branchId: branch?.id, status: status === 'all' ? undefined : status, dateFrom: from, dateTo: to }), 'reconciliation.csv')}>
          <Download size={15} /> خروجی CSV
        </button>
      </div>
      {!list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.data.length ? (
        <EmptyState title="هنوز سندی محاسبه نشده است">
          {manage && <button className="op-btn primary" onClick={() => { write.reset(); setCreating(null); }}>محاسبه مغایرت امروز</button>}
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {list.data.data.map((r) => (
            <div key={r.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={'/finance/reconciliation/' + r.id}>
                  {r.date} · {r.branchName}
                </Link>
                <small className="block">
                  پرداخت‌ها <Money value={r.paymentsTotal} currency={r.currency} /> · استرداد <Money value={r.refundsTotal} currency={r.currency} /> · هزینه <Money value={r.expensesTotal} currency={r.currency} /> · مغایرت <Money value={r.discrepancy} currency={r.currency} />
                </small>
              </span>
              <StatusLabel status={r.status} map="reconciliation" />
            </div>
          ))}
          <Pager meta={list.data.meta as FinancePageMeta} onPage={setPage} />
        </section>
      )}

      {creating !== undefined && manage && (
        <Dialog title="محاسبه مغایرت روزانه" close={() => setCreating(undefined)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setConfirming({ date: field(f, 'date'), note: field(f, 'note') });
            }}
          >
            <label>
              تاریخ (روز عملیاتی)
              <input name="date" type="date" required defaultValue={todayIso()} />
            </label>
            <label className="full">
              یادداشت
              <input name="note" maxLength={500} placeholder="اختیاری" />
            </label>
            <p className="full">
              پرداخت‌ها به تفکیک روش، استردادها، هزینه‌های تأییدشده، باقی‌مانده سفارش‌ها و تراز شیفت‌های بسته‌شده همان روز محاسبه و به‌عنوان سند تغییرناپذیر ذخیره می‌شود.
            </p>
            <FinanceWriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary">بررسی و تأیید</button>
              <button type="button" className="op-btn" onClick={() => setCreating(undefined)}>انصراف</button>
            </div>
          </form>
        </Dialog>
      )}

      {confirming && branch && (
        <ConfirmDialog
          title="تأیید محاسبه مغایرت"
          message={`مغایرت ${confirming.date} برای شعبه ${branch.name} محاسبه و ذخیره می‌شود. این سند پس از ثبت قابل تغییر نیست (فلاگ تسویه بعداً بدون دست زدن به ارقام ثبت می‌شود).`}
          confirmLabel="محاسبه و ذخیره"
          busy={write.isPending}
          close={() => setConfirming(null)}
          onConfirm={() =>
            write.mutate(
              { path: 'finance/reconciliation', body: { requestId: requestId(), branchId: branch.id, date: confirming.date, note: confirming.note } },
              { onSuccess: () => { setConfirming(null); setCreating(undefined); void list.refetch(); } },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </>
  );
}
