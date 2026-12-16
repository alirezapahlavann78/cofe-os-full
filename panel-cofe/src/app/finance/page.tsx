'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { FinanceDashboard } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, BranchPicker, NoBranches } from '@/components/inventory/UI';
import { FinanceTabs, StatusLabel, Money, KpiCard, todayIso, daysAgoIso, toFa } from '@/components/finance/UI';
import { useFinance, query } from '@/lib/api/finance';
import { useBranch } from '@/lib/api/inventory';
import { formatDateFa } from '@/lib/i18n';

/** Finance overview: backend KPIs only — sales are labeled sales, profit is labeled estimated. */
export default function FinanceOverview() {
  const { identity } = useCafeRole();
  const { branches, branch, query: branchQuery } = useBranch(identity);
  const [from, setFrom] = useState(() => daysAgoIso(29));
  const [to, setTo] = useState(() => todayIso());
  const dash = useFinance<FinanceDashboard>('finance/dashboard' + query({ branchId: branch?.id, dateFrom: from, dateTo: to }));
  const currency = branch?.currency ?? 'IRT';
  const failed = branchQuery.isError || dash.isError;

  return (
    <>
      <PageHeader title="امور مالی" subtitle="پرداخت‌ها، صندوق، هزینه‌ها و گزارش‌های مالی شعبه‌ها">
        <BranchPicker />
      </PageHeader>
      <FinanceTabs />
      {branchQuery.isPending ? (
        <Load query={branchQuery} />
      ) : !branches.length ? (
        <NoBranches />
      ) : failed ? (
        <Load query={{ isError: true, refetch: () => { void branchQuery.refetch(); void dash.refetch(); } }} />
      ) : !dash.data ? (
        <Load query={{ isError: false, refetch: () => undefined }} />
      ) : (
        <>
          <div className="inv-tools">
            <label>
              از تاریخ
              <input type="date" aria-label="از تاریخ" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              تا تاریخ
              <input type="date" aria-label="تا تاریخ" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </label>
            {dash.data.currencyNote === 'MULTI_CURRENCY' && (
              <span className="pill">مبالغ هر ارز جداگانه جمع شده‌اند؛ بدون تبدیل ارز</span>
            )}
          </div>
          <div className="inv-grid">
            <KpiCard label="فروش ناخالص" value={<Money value={dash.data.kpis.grossSales} currency={currency} />} hint={`از ${toFa(dash.data.kpis.orderCount)} سفارش`} />
            <KpiCard label="فروش خالص" value={<Money value={dash.data.kpis.netSales} currency={currency} />} hint="پس از کسر استردادها" />
            <KpiCard label="دریافتی‌های پرداخت" value={<Money value={dash.data.kpis.paymentsReceived} currency={currency} />} hint={`${toFa(dash.data.kpis.paymentCount)} پرداخت`} />
            <KpiCard label="باقی‌مانده سفارش‌ها" value={<Money value={dash.data.kpis.outstanding} currency={currency} />} hint="جمع مانده قابل وصول" />
            <KpiCard label="استردادها" value={<Money value={dash.data.kpis.refundsTotal} currency={currency} />} hint="استردادهای تأییدشده" tone={Number(dash.data.kpis.refundsTotal) > 0 ? 'off' : undefined} />
            <KpiCard label="هزینه‌های تأییدشده" value={<Money value={dash.data.kpis.expensesApproved} currency={currency} />} hint={`${toFa(dash.data.kpis.expenseCount)} هزینه`} />
            <KpiCard label="سود تخمینی ناخالص" value={<Money value={dash.data.kpis.estimatedGrossProfit} currency={currency} />} hint="فروش خالص منهای بهای تمام‌شده دستور پخت — تخمینی، نه سود قطعی" />
            <KpiCard label="موجودی نقدی صندوق‌ها" value={<Money value={dash.data.kpis.cashBalance} currency={currency} />} hint="جمع واریزها منهای برداشت‌های ثبت‌شده" />
          </div>

          <section className="surface padded" style={{ marginTop: 16 }}>
            <h2>روند روزانه</h2>
            {!dash.data.trend.length ? (
              <EmptyState title="در این بازه فروشی ثبت نشده است" />
            ) : (
              <table>
                <thead>
                  <tr><th>تاریخ</th><th>فروش</th><th>دریافتی</th><th>سفارش</th></tr>
                </thead>
                <tbody>
                  {dash.data.trend.map((t) => (
                    <tr key={t.date}>
                      <td>{formatDateFa(t.date + 'T00:00:00Z')}</td>
                      <td><Money value={t.sales} currency={currency} /></td>
                      <td><Money value={t.payments} currency={currency} /></td>
                      <td>{toFa(t.orders)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="surface padded" style={{ marginTop: 16 }}>
            <h2>آخرین رویدادهای مالی</h2>
            {!dash.data.recent.length ? (
              <EmptyState title="رویدادی در این بازه نیست" />
            ) : (
              <div className="c-list">
                {dash.data.recent.map((r) => (
                  <div key={r.type + r.id} className="c-row spread" style={{ padding: '8px 0', borderBottom: '1px solid var(--rule)' }}>
                    <span className="grow">
                      <StatusLabel status={r.status} map={r.type === 'EXPENSE' ? 'expense' : r.type === 'REFUND' ? 'refund' : 'payment'} />{' '}
                      {r.type === 'EXPENSE' ? 'هزینه' : r.type === 'REFUND' ? 'استرداد' : 'پرداخت'} {r.label && <small>· {r.label}</small>}
                    </span>
                    <Money value={r.amount} currency={currency} />
                    <small>{formatDateFa(r.at)}</small>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="surface padded" style={{ marginTop: 16 }}>
            <div className="c-row">
              <Link className="op-btn" href="/finance/reports">گزارش‌های تفصیلی <ArrowLeft size={14} /></Link>
              <Link className="op-btn" href="/finance/payments">پرداخت‌ها</Link>
              <Link className="op-btn" href="/finance/reconciliation">مغایرت‌گیری</Link>
              <Link className="op-btn" href="/finance/sessions">شیفت‌های صندوق</Link>
            </div>
          </section>
        </>
      )}
    </>
  );
}
