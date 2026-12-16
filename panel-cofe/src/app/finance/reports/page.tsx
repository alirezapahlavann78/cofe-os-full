'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { paymentMethodLabels, type FinanceReport } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load } from '@/components/inventory/UI';
import { FinanceTabs, Money, KpiCard, todayIso, daysAgoIso, toFa } from '@/components/finance/UI';
import { useFinance, query, downloadCsv } from '@/lib/api/finance';
import { useBranch } from '@/lib/api/inventory';
import { formatDateFa } from '@/lib/i18n';

type BranchRow = { branchId: string; branchName: string; currency: string; orderCount: number; grossSales: string; netSales: string; paymentsReceived: string; refundsTotal: string; expensesApproved: string; estimatedGrossProfit: string };
type ProductRow = { productId: string; product: string; quantity: number; sales: string; cost: string | null; profit: string | null; marginPct: string | null; costAvailable: boolean };

const KINDS: [string, string][] = [['daily', 'روزانه'], ['weekly', 'هفتگی'], ['monthly', 'ماهانه'], ['custom', 'دلخواه'], ['branches', 'مقایسه شعب'], ['products', 'سودمحصولات']];

/** Report explorer: presets + comparisons, CSV export, honest estimated labels. */
export default function FinanceReportsPage() {
  const { identity } = useCafeRole();
  const { branch } = useBranch(identity);
  const [kind, setKind] = useState('daily');
  const [from, setFrom] = useState(() => daysAgoIso(6));
  const [to, setTo] = useState(() => todayIso());

  const isCustom = kind === 'custom';
  const isBranches = kind === 'branches';
  const isProducts = kind === 'products';
  const path = isBranches
    ? 'finance/reports/branches' + query({ branchId: branch?.id, dateFrom: from, dateTo: to })
    : isProducts
      ? 'finance/reports/products' + query({ branchId: branch?.id, dateFrom: from, dateTo: to })
      : 'finance/reports/' + kind + query({ branchId: branch?.id, dateFrom: isCustom ? from : kind === 'daily' ? from : undefined, dateTo: isCustom ? to : kind === 'daily' ? from : to });
  const report = useFinance<FinanceReport | { rows: BranchRow[]; range: { from: string; to: string } } | { rows: ProductRow[]; range: { from: string; to: string }; limitation?: string }>(path);
  const currency = branch?.currency ?? 'IRT';
  const data = report.data as FinanceReport | undefined;
  const branchRows = !isBranches && !isProducts ? undefined : ((report.data as { rows?: unknown })?.rows as BranchRow[] | ProductRow[] | undefined);

  return (
    <>
      <PageHeader title="گزارش‌های مالی" subtitle="روزانه/هفتگی/ماهانه/دلخواه، مقایسه شعب و سودمحصولات — همه از محاسبات بک‌اند">
        <button className="op-btn" onClick={() => void downloadCsv('finance/reports/export' + query({ report: kind, branchId: branch?.id, dateFrom: from, dateTo: to }), `finance-${kind}.csv`)}>
          <Download size={15} /> خروجی CSV
        </button>
      </PageHeader>
      <FinanceTabs />
      <nav className="menu-tabs" aria-label="نوع گزارش">
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" aria-current={kind === k ? 'page' : undefined} className={kind === k ? 'active' : ''} onClick={() => setKind(k)}>
            {label}
          </button>
        ))}
      </nav>
      {(isCustom || kind === 'daily' || kind === 'weekly' || kind === 'monthly' || isBranches || isProducts) && (
        <div className="inv-tools">
          <label>
            از تاریخ
            <input type="date" aria-label="از تاریخ" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            تا تاریخ
            <input type="date" aria-label="تا تاریخ" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </label>
          {isCustom && !from && <span className="pill off">تاریخ شروع و پایان برای گزارش دلخواه لازم است</span>}
        </div>
      )}

      {!report.isSuccess ? (
        <Load query={report} />
      ) : isBranches ? (
        <section className="surface padded">
          <h2>مقایسه شعب</h2>
          <table>
            <thead>
              <tr><th>شعبه</th><th>سفارش</th><th>فروش ناخالص</th><th>فروش خالص</th><th>دریافتی</th><th>استرداد</th><th>هزینه</th><th>سود تخمینی</th></tr>
            </thead>
            <tbody>
              {(branchRows as BranchRow[]).map((b) => (
                <tr key={b.branchId}>
                  <td>{b.branchName}</td>
                  <td>{toFa(b.orderCount)}</td>
                  <td><Money value={b.grossSales} currency={b.currency} /></td>
                  <td><Money value={b.netSales} currency={b.currency} /></td>
                  <td><Money value={b.paymentsReceived} currency={b.currency} /></td>
                  <td><Money value={b.refundsTotal} currency={b.currency} /></td>
                  <td><Money value={b.expensesApproved} currency={b.currency} /></td>
                  <td><Money value={b.estimatedGrossProfit} currency={b.currency} /></td>
                </tr>
              ))}
              {!(branchRows as BranchRow[]).length && <tr><td colSpan={8}>شعبه‌ای یافت نشد.</td></tr>}
            </tbody>
          </table>
        </section>
      ) : isProducts ? (
        <section className="surface padded">
          <h2>سودآوری محصولات</h2>
          {(report.data as { limitation?: string }).limitation && (
            <p className="pill">{(report.data as { limitation: string }).limitation}</p>
          )}
          <table>
            <thead>
              <tr><th>محصول</th><th>تعداد</th><th>فروش</th><th>بهای تمام‌شده</th><th>سود</th><th>حاشیه</th></tr>
            </thead>
            <tbody>
              {(branchRows as ProductRow[]).map((p) => (
                <tr key={p.productId}>
                  <td>{p.product}</td>
                  <td>{toFa(p.quantity)}</td>
                  <td><Money value={p.sales} currency={currency} /></td>
                  <td>{p.costAvailable ? <Money value={p.cost} currency={currency} /> : <span className="pill">بدون قیمت تمام‌شده معتبر</span>}</td>
                  <td>{p.profit !== null ? <Money value={p.profit} currency={currency} /> : '—'}</td>
                  <td>{p.marginPct ? `${p.marginPct}٪` : '—'}</td>
                </tr>
              ))}
              {!(branchRows as ProductRow[]).length && <tr><td colSpan={6}>محصولی در این بازه فروخته نشده است.</td></tr>}
            </tbody>
          </table>
        </section>
      ) : !data ? (
        <EmptyState title="داده‌ای برای این بازه نیست" />
      ) : (
        <>
          <div className="inv-grid">
            <KpiCard label="فروش ناخالص" value={<Money value={data.kpis.grossSales} currency={currency} />} />
            <KpiCard label="فروش خالص" value={<Money value={data.kpis.netSales} currency={currency} />} hint="پس از استرداد" />
            <KpiCard label="دریافتی‌ها" value={<Money value={data.kpis.paymentsReceived} currency={currency} />} />
            <KpiCard label="باقی‌مانده" value={<Money value={data.kpis.outstanding} currency={currency} />} />
            <KpiCard label="هزینه‌ها" value={<Money value={data.kpis.expensesApproved} currency={currency} />} />
            <KpiCard label="بهای تمام‌شده (تخمین)" value={<Money value={data.kpis.estimatedCogs} currency={currency} />} hint="از مصرف دستور پخت" />
            <KpiCard label="سود تخمینی ناخالص" value={<Money value={data.kpis.estimatedGrossProfit} currency={currency} />} hint="سود قطعی/حسابرسی‌شده نیست" />
            <KpiCard label="سود تخمینی پس از هزینه" value={<Money value={data.kpis.estimatedNetResult} currency={currency} />} hint="فروش خالص − بهای تمام‌شده − هزینه‌ها" />
          </div>

          <section className="surface padded" style={{ marginTop: 16 }}>
            <h2>دریافتی به تفکیک روش پرداخت</h2>
            <table>
              <thead><tr><th>روش</th><th>مبلغ</th><th>تعداد</th></tr></thead>
              <tbody>
                {Object.entries(data.paymentsByMethod).map(([m, v]) => (
                  <tr key={m}><td>{paymentMethodLabels[m] ?? m}</td><td><Money value={v.total} currency={currency} /></td><td>{toFa(v.count)}</td></tr>
                ))}
                {!Object.keys(data.paymentsByMethod).length && <tr><td colSpan={3}>پرداختی در این بازه نیست.</td></tr>}
              </tbody>
            </table>
          </section>

          <section className="surface padded" style={{ marginTop: 16 }}>
            <h2>هزینه‌ها به تفکیک دسته</h2>
            <table>
              <thead><tr><th>دسته</th><th>مبلغ</th><th>تعداد</th></tr></thead>
              <tbody>
                {data.expensesByCategory.map((c) => (
                  <tr key={c.category}><td>{c.category}</td><td><Money value={c.total} currency={currency} /></td><td>{toFa(c.count)}</td></tr>
                ))}
                {!data.expensesByCategory.length && <tr><td colSpan={3}>هزینه‌ای در این بازه تأیید نشده است.</td></tr>}
              </tbody>
            </table>
          </section>

          <section className="surface padded" style={{ marginTop: 16 }}>
            <h2>روند</h2>
            <table>
              <thead><tr><th>تاریخ</th><th>فروش</th><th>دریافتی</th><th>سفارش</th></tr></thead>
              <tbody>
                {data.trend.map((t) => (
                  <tr key={t.date}><td>{formatDateFa(t.date + 'T00:00:00Z')}</td><td><Money value={t.sales} currency={currency} /></td><td><Money value={t.payments} currency={currency} /></td><td>{toFa(t.orders)}</td></tr>
                ))}
                {!data.trend.length && <tr><td colSpan={4}>داده‌ای در این بازه نیست.</td></tr>}
              </tbody>
            </table>
          </section>

          {!!data.refunds.length && (
            <section className="surface padded" style={{ marginTop: 16 }}>
              <h2>استردادهای این بازه</h2>
              <table>
                <thead><tr><th>سفارش</th><th>مبلغ</th><th>روش</th><th>دلیل</th><th>تاریخ</th></tr></thead>
                <tbody>
                  {data.refunds.map((r) => (
                    <tr key={r.id}>
                      <td><bdi dir="ltr">#{r.orderId.slice(-8)}</bdi></td>
                      <td><Money value={r.amount} currency={r.currency} /></td>
                      <td>{paymentMethodLabels[r.method] ?? r.method}</td>
                      <td>{r.reason}</td>
                      <td>{formatDateFa(r.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <p className="pill" style={{ marginTop: 12 }}>{data.limitation}</p>
        </>
      )}
    </>
  );
}
