'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Settings2 } from 'lucide-react';
import type { LoyaltyAccountView, LoyaltySettingsView, Paged } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Pager, Dialog, field } from '@/components/inventory/UI';
import { LoyaltyTabs, CrmError, Points, Stat } from '@/components/crm/UI';
import { query, useCrm, useCrmWrite } from '@/lib/api/crm';

/** Loyalty overview: settings (manager), account balances and quick links. */
export default function LoyaltyPage() {
  const { manage } = useCafeRole();
  const [page, setPage] = useState(1);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const settings = useCrm<LoyaltySettingsView>('loyalty/settings');
  const accounts = useCrm<Paged<LoyaltyAccountView>>('loyalty/accounts' + query({ page, limit: 25 }));
  const analytics = useCrm<{ loyalty: { pointsIssued: number; pointsRedeemed: number; pointsOutstanding: number; accounts: number } }>('crm/analytics');
  const write = useCrmWrite();

  return (
    <>
      <PageHeader title="وفاداری" subtitle="کسب امتیاز از خرید، موجودی مشتریان و تنظیمات موتور امتیاز">
        {manage && (
          <button className="op-btn" onClick={() => { write.reset(); setSettingsOpen(true); }}>
            <Settings2 size={16} /> تنظیمات امتیاز
          </button>
        )}
      </PageHeader>
      <LoyaltyTabs />

      <div className="inv-kpis">
        <Stat
          label="امتیاز صادرشده"
          value={analytics.isSuccess ? <Points value={analytics.data.loyalty.pointsIssued} /> : '…'}
        />
        <Stat
          label="امتیاز صرف‌شده"
          value={analytics.isSuccess ? <Points value={analytics.data.loyalty.pointsRedeemed} /> : '…'}
        />
        <Stat
          label="امتیاز در گردش"
          value={analytics.isSuccess ? <Points value={analytics.data.loyalty.pointsOutstanding} /> : '…'}
        />
        <Stat label="حساب‌های فعال" value={analytics.isSuccess ? analytics.data.loyalty.accounts : '…'} />
      </div>

      <div className="surface" style={{ padding: 14, marginBottom: 14 }}>
        <div className="c-row spread">
          <span>
            <b>نرخ کسب امتیاز:</b>{' '}
            <bdi dir="ltr">{settings.data?.earnRate ?? '—'}</bdi> امتیاز به ازای هر واحد پرداخت
            {settings.data && (
              <>
                {' · '}کف خرید: <bdi dir="ltr">{settings.data.minPurchase}</bdi>
                {' · '}حداکثر در هر سفارش: {settings.data.maxEarnPerOrder || 'نامحدود'}
                {' · '}انتظار: {settings.data.pendingDays} روز
                {' · '}انقضا: {settings.data.expiryDays || 'بدون'} روز
              </>
            )}
          </span>
          <Link className="op-btn" href="/loyalty/points">گردش امتیاز</Link>
        </div>
      </div>

      <h3 style={{ margin: '0 0 10px' }}>حساب‌های وفاداری</h3>
      {!accounts.isSuccess ? (
        <Load query={accounts} />
      ) : !accounts.data.data.length ? (
        <EmptyState title="هنوز حساب وفاداری ساخته نشده است">
          <small>حساب به‌صورت خودکار با اولین خرید یا امتیازدهی دستی ساخته می‌شود.</small>
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {accounts.data.data.map((a) => (
            <div key={a.customerId} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={`/customers/${a.customerId}`}>{a.customerName}</Link>
                <small className="block">
                  کسب: {a.earnedTotal} · صرف: {a.redeemedTotal} · انقضا: {a.expiredTotal} · بازگشت: {a.reversedTotal}
                </small>
              </span>
              <span className="c-row">
                <span className="pill" title="در دسترس">در دسترس: <Points value={a.available} /></span>
                {a.pending > 0 && <span className="pill off">در انتظار: {a.pending}</span>}
                <b><Points value={a.balance} /></b>
              </span>
            </div>
          ))}
          <Pager meta={accounts.data.meta} onPage={setPage} />
        </section>
      )}

      {settingsOpen && (
        <Dialog title="تنظیمات موتور امتیاز" close={() => setSettingsOpen(false)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              write.mutate(
                {
                  path: 'loyalty/settings',
                  method: 'PUT',
                  body: {
                    earnRate: field(f, 'earnRate'),
                    pointValue: field(f, 'pointValue'),
                    minPurchase: field(f, 'minPurchase'),
                    maxEarnPerOrder: Number(field(f, 'maxEarnPerOrder')),
                    pendingDays: Number(field(f, 'pendingDays')),
                    expiryDays: Number(field(f, 'expiryDays')),
                  },
                },
                { onSuccess: () => setSettingsOpen(false) },
              );
            }}
          >
            <label>
              نرخ کسب (امتیاز هر واحد پرداخت)
              <input name="earnRate" required dir="ltr" pattern="\d+(\.\d+)?" defaultValue={settings.data?.earnRate ?? '1.0000'} />
            </label>
            <label>
              ارزش نمایشی هر امتیاز
              <input name="pointValue" required dir="ltr" pattern="\d+(\.\d+)?" defaultValue={settings.data?.pointValue ?? '100'} />
            </label>
            <label>
              کف خرید
              <input name="minPurchase" required dir="ltr" pattern="\d+(\.\d+)?" defaultValue={settings.data?.minPurchase ?? '0.00'} />
            </label>
            <label>
              حداکثر امتیاز هر سفارش (۰ = نامحدود)
              <input name="maxEarnPerOrder" type="number" min={0} required defaultValue={settings.data?.maxEarnPerOrder ?? 0} />
            </label>
            <label>
              روزهای انتظار
              <input name="pendingDays" type="number" min={0} max={3650} required defaultValue={settings.data?.pendingDays ?? 0} />
            </label>
            <label>
              روزهای انقضا (۰ = بدون انقضا)
              <input name="expiryDays" type="number" min={0} max={3650} required defaultValue={settings.data?.expiryDays ?? 0} />
            </label>
            <p className="full block">
              امتیاز هرگز پول نیست و روی مبلغ سفارش اثر نمی‌گذارد؛ همه تغییرات در دفتر نوشتاری غیرقابل تغییر ثبت می‌شود.
            </p>
            <CrmError error={write.error} />
            <div className="c-row end gap">
              <button type="button" className="op-btn" onClick={() => setSettingsOpen(false)}>انصراف</button>
              <button type="submit" className="op-btn primary" disabled={write.isPending}>ذخیره تنظیمات</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
