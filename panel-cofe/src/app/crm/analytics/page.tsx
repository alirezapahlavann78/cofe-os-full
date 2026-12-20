'use client';
import { useState } from 'react';
import Link from 'next/link';
import type { CrmAnalytics } from '@cafe/contracts';
import { PageHeader } from '@/components/orders/OrderViews';
import { Load, Alert } from '@/components/inventory/UI';
import { CustomersTabs, Points, Stat } from '@/components/crm/UI';
import { query, useCrm } from '@/lib/api/crm';
import { formatDateFa } from '@/lib/i18n';

function pct(v: string): string {
  const n = Number(v);
  if (Number.isNaN(n)) return '—';
  return `${(n * 100).toLocaleString('fa-IR', { maximumFractionDigits: 1 })}٪`;
}

function money(v: string): string {
  const n = Number(v);
  if (Number.isNaN(n)) return '—';
  return n.toLocaleString('fa-IR', { maximumFractionDigits: 2 });
}

/** Customer analytics: every metric documented, data insufficiency shown explicitly. */
export default function CrmAnalyticsPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const report = useCrm<CrmAnalytics>('crm/analytics' + query({ dateFrom: from || undefined, dateTo: to || undefined }));

  if (report.isPending || report.isError) return <Load query={report} />;
  const r = report.data;

  return (
    <>
      <PageHeader title="تحلیل مشتریان" subtitle="شاخص‌ها روی داده واقعی دیتابیس — با ذکر صریح محدودیت‌های هر شاخص" />
      <CustomersTabs />

      <div className="inv-tools">
        <input type="date" aria-label="از تاریخ" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" aria-label="تا تاریخ" value={to} onChange={(e) => setTo(e.target.value)} />
        <small>
          بازه: {formatDateFa(r.range.from)} تا {formatDateFa(r.range.to)}
        </small>
      </div>

      <div className="inv-kpis">
        <Stat label="کل مشتریان" value={r.totals.totalCustomers} />
        <Stat label="مشتریان جدید (بازه)" value={r.totals.newCustomers} />
        <Stat label="تکرارکنندگان" value={r.totals.returningCustomers} />
        <Stat label="فعال (۹۰ روز اخیر)" value={r.totals.activeCustomers} />
        <Stat label="غیرفعال" value={r.totals.inactiveCustomers} hint={`بدون سفارش: ${r.totals.neverOrdered}`} />
        <Stat label="نرخ تکرار خرید" value={pct(r.rates.repeatPurchaseRate)} />
        <Stat label="نرخ ماندگاری" value={pct(r.rates.retentionRate)} />
        <Stat label="میانگین سبد (بازه)" value={money(r.rates.averageOrderValue)} />
        <Stat label="ارزش طول عمر مشتری" value={money(r.rates.customerLifetimeValue)} />
        <Stat label="مشارکت وفاداری" value={pct(r.rates.loyaltyParticipation)} />
      </div>

      <div className="inv-kpis">
        <Stat label="امتیاز صادرشده" value={<Points value={r.loyalty.pointsIssued} />} />
        <Stat label="امتیاز صرف‌شده" value={<Points value={r.loyalty.pointsRedeemed} />} />
        <Stat label="امتیاز منقضی‌شده" value={<Points value={r.loyalty.pointsExpired} />} />
        <Stat label="امتیاز در گردش" value={<Points value={r.loyalty.pointsOutstanding} />} />
        <Stat label="حساب‌های وفاداری" value={r.loyalty.accounts} />
      </div>

      <div className="inv-kpis">
        <div className="surface inv-card">
          <small>توزیع سطح عضویت</small>
          {r.tierDistribution.length === 0 ? (
            <b>—</b>
          ) : (
            <ul style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
              {r.tierDistribution.map((t) => (
                <li key={t.tier}>{t.tier}: {t.count.toLocaleString('fa-IR')}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="surface inv-card">
          <small>توزیع سگمنت‌ها (فعال)</small>
          {r.segmentDistribution.length === 0 ? (
            <b>—</b>
          ) : (
            <ul style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
              {r.segmentDistribution.map((s) => (
                <li key={s.segment}>{s.segment}: {s.count.toLocaleString('fa-IR')}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="surface inv-card">
          <small>روند جذب (مشتریان جدید)</small>
          {r.acquisitionTrend.length === 0 ? (
            <b>—</b>
          ) : (
            <ul style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
              {r.acquisitionTrend.slice(-7).map((d) => (
                <li key={d.day}><bdi dir="ltr">{d.day}</bdi>: {d.count.toLocaleString('fa-IR')}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <h3 style={{ margin: '6px 0 10px' }}>برترین مشتریان</h3>
      {r.topCustomers.length === 0 ? (
        <p className="c-empty">داده‌ای برای رتبه‌بندی وجود ندارد.</p>
      ) : (
        <section className="surface c-list">
          {r.topCustomers.map((c) => (
            <div key={c.id} className="c-row spread" style={{ padding: '10px 18px', borderBottom: '1px solid var(--rule)' }}>
              <Link href={`/customers/${c.id}`}>{c.name}</Link>
              <span className="c-row">
                <span className="pill">{c.orderCount} سفارش</span>
                <bdi dir="ltr">{c.totalSpend}</bdi>
              </span>
            </div>
          ))}
        </section>
      )}

      <h3 style={{ margin: '16px 0 8px' }}>محدودیت‌ها و تعاریف شاخص‌ها</h3>
      <ul style={{ paddingInlineStart: 20 }}>
        {r.limitations.map((l) => (
          <li key={l} style={{ marginBottom: 4 }}>{l}</li>
        ))}
      </ul>
      <Alert>
        اگر بازه انتخاب‌شده داده کافی نداشته باشد، شاخص‌های مشتق‌شده صفر یا «—» نمایش داده می‌شوند؛ عدد گمراه‌کننده جایگزین نمی‌شود.
      </Alert>
    </>
  );
}
