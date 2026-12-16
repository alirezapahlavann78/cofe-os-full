'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Download, Plus } from 'lucide-react';
import { PAYMENT_METHODS, paymentMethodLabels, type FinancePageMeta, type Paged, type PaymentView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Pager, Dialog, field } from '@/components/inventory/UI';
import { FinanceTabs, StatusLabel, Money, ConfirmDialog, FinanceWriteError } from '@/components/finance/UI';
import { downloadCsv, query, requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';
import { useBranch } from '@/lib/api/inventory';
import { formatDateFa } from '@/lib/i18n';

type SessionRow = { id: string; registerName: string | null; branchName: string | null; status: string; openingBalance: string };

/** Payments list: filters, CSV export, and manual/split payment recording (staff+). */
export default function PaymentsPage() {
  const { identity } = useCafeRole();
  const { branch } = useBranch(identity);
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('all');
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState<undefined | null>(undefined);
  const [confirming, setConfirming] = useState<null | { orderId: string; method: string; amount: string; sessionId?: string; reference: string; note: string }>(null);

  const list = useFinance<Paged<PaymentView>>(
    'finance/payments' + query({ branchId: branch?.id, search, method: method === 'all' ? undefined : method, status: status === 'all' ? undefined : status, dateFrom: from, dateTo: to, page, limit: 25 }),
  );
  const sessions = useFinance<{ data: SessionRow[] }>(creating !== undefined ? 'finance/cash-registers/sessions' + query({ branchId: branch?.id, status: 'OPEN', limit: 50 }) : null);
  const write = useFinanceWrite();

  return (
    <>
      <PageHeader title="پرداخت‌ها" subtitle="ثبت پرداخت (نقدی/کارت/آنلاین)، پرداخت تقسیمی و سوابق هر سفارش">
        <button className="op-btn primary" onClick={() => { write.reset(); setCreating(null); }}>
          <Plus size={17} /> ثبت پرداخت
        </button>
      </PageHeader>
      <FinanceTabs />
      <div className="inv-tools">
        <input aria-label="جستجو" placeholder="مرجع یا یادداشت" value={search} maxLength={100} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select aria-label="روش پرداخت" value={method} onChange={(e) => { setMethod(e.target.value); setPage(1); }}>
          <option value="all">همه روش‌ها</option>
          {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{paymentMethodLabels[m] ?? m}</option>)}
        </select>
        <select aria-label="وضعیت" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="all">همه وضعیت‌ها</option>
          <option value="COMPLETED">تکمیل‌شده</option>
          <option value="PENDING">در انتظار</option>
          <option value="PARTIALLY_REFUNDED">استرداد جزئی</option>
          <option value="REFUNDED">استرداد کامل</option>
          <option value="FAILED">ناموفق</option>
          <option value="CANCELLED">لغو‌شده</option>
        </select>
        <input type="date" aria-label="از تاریخ" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        <input type="date" aria-label="تا تاریخ" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
        <button className="op-btn" onClick={() => void downloadCsv('finance/payments/export' + query({ branchId: branch?.id, search, method: method === 'all' ? undefined : method, status: status === 'all' ? undefined : status, dateFrom: from, dateTo: to }), 'payments.csv')}>
          <Download size={15} /> خروجی CSV
        </button>
      </div>
      {!list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.data.length ? (
        <EmptyState title="پرداختی ثبت نشده است">
          <button className="op-btn primary" onClick={() => { write.reset(); setCreating(null); }}>ثبت اولین پرداخت</button>
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {list.data.data.map((p) => (
            <div key={p.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={'/finance/payments/' + p.id}>
                  <bdi dir="ltr">#{p.orderRef?.slice(-8) ?? p.id.slice(-8)}</bdi> · {p.branchName ?? '—'}
                </Link>
                <small className="block">
                  {paymentMethodLabels[p.method] ?? p.method} · {p.cashierName ?? 'صندوق‌دار'} · {formatDateFa(p.createdAt)}
                  {p.reference && <> · مرجع: {p.reference}</>}
                </small>
              </span>
              <span className="c-row">
                <StatusLabel status={p.status} />
                <Money value={p.amount} currency={p.currency} />
              </span>
            </div>
          ))}
          <Pager meta={list.data.meta as FinancePageMeta} onPage={setPage} />
        </section>
      )}

      {creating !== undefined && (
        <Dialog title="ثبت پرداخت" close={() => setCreating(undefined)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setConfirming({
                orderId: field(f, 'orderId'),
                method: field(f, 'method'),
                amount: field(f, 'amount'),
                sessionId: field(f, 'method') === 'CASH' ? field(f, 'sessionId') || undefined : undefined,
                reference: field(f, 'reference'),
                note: field(f, 'note'),
              });
            }}
          >
            <label className="full">
              شناسه سفارش
              <input name="orderId" required maxLength={100} dir="ltr" placeholder="order-…" />
            </label>
            <label>
              روش پرداخت
              <select name="method" defaultValue="CASH">
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{paymentMethodLabels[m] ?? m}</option>)}
              </select>
            </label>
            <label>
              مبلغ
              <input name="amount" required inputMode="decimal" pattern="\d{1,9}(\.\d{1,4})?" placeholder="0.00" />
            </label>
            <label className="full">
              شیفت صندوق (برای نقدی الزامی)
              <select name="sessionId" defaultValue="">
                <option value="">—</option>
                {(sessions.data?.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>{s.registerName ?? s.id} · {s.branchName}</option>
                ))}
              </select>
            </label>
            <label>
              مرجع
              <input name="reference" maxLength={300} />
            </label>
            <label>
              یادداشت
              <input name="note" maxLength={500} />
            </label>
            <p className="full">پرداخت بیشتر از باقی‌مانده سفارش ثبت نمی‌شود. پرداخت‌های متوالی روی یک سفارش = پرداخت تقسیمی.</p>
            <div className="full c-row">
              <button type="submit" className="op-btn primary">بررسی و تأیید</button>
              <button type="button" className="op-btn" onClick={() => setCreating(undefined)}>انصراف</button>
            </div>
          </form>
        </Dialog>
      )}

      {confirming && (
        <ConfirmDialog
          title="تأیید ثبت پرداخت"
          message={`پرداخت ${confirming.amount} با روش ${paymentMethodLabels[confirming.method] ?? confirming.method} روی سفارش ${confirming.orderId} ثبت می‌شود. این عملیات مالی قابل حذف نیست و وضعیت پرداخت سفارش را به‌روز می‌کند.`}
          confirmLabel="ثبت پرداخت"
          busy={write.isPending}
          close={() => setConfirming(null)}
          onConfirm={() =>
            write.mutate(
              { path: 'finance/payments', body: { requestId: requestId(), ...confirming } },
              { onSuccess: () => { setConfirming(null); setCreating(undefined); } },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </>
  );
}
