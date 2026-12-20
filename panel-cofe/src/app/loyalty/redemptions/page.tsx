'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Gift } from 'lucide-react';
import type { CustomerView, Paged, RedemptionView, RewardView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Pager, Dialog, field, Alert } from '@/components/inventory/UI';
import { LoyaltyTabs, CrmError, RedemptionStatus, Points, Stat } from '@/components/crm/UI';
import { query, requestId, useCrm, useCrmWrite } from '@/lib/api/crm';
import { formatDateFa } from '@/lib/i18n';

/** Redemption history: redeem (staff+) and cancel (manager) with full validation. */
export default function LoyaltyRedemptionsPage() {
  const { manage } = useCafeRole();
  const [page, setPage] = useState(1);
  const [redeeming, setRedeeming] = useState(false);
  const [cancelling, setCancelling] = useState<RedemptionView | null>(null);

  const list = useCrm<Paged<RedemptionView>>('loyalty/redemptions' + query({ page, limit: 25 }));
  const customers = useCrm<Paged<CustomerView>>(redeeming ? 'customers' + query({ limit: 100, status: 'ACTIVE' }) : null);
  const rewards = useCrm<{ data: RewardView[] }>(redeeming ? 'loyalty/rewards' : null);
  const write = useCrmWrite();

  const rows = list.data?.data ?? [];

  return (
    <>
      <PageHeader title="سوابق صرف جایزه" subtitle="صرف امتیاز برای جوایز — بدون پرداخت مالی، با اعتبارسنجی موجودی و امتیاز">
        <button className="op-btn primary" onClick={() => { write.reset(); setRedeeming(true); }}>
          <Gift size={17} /> صرف جایزه
        </button>
      </PageHeader>
      <LoyaltyTabs />

      <div className="inv-kpis">
        <Stat label="کل صرف‌ها" value={list.isSuccess ? list.data.meta.total : '…'} />
        <Stat label="انجام‌شده" value={rows.filter((r) => r.status === 'COMPLETED').length} />
        <Stat label="لغوشده" value={rows.filter((r) => r.status === 'CANCELLED').length} />
      </div>

      {!list.isSuccess ? (
        <Load query={list} />
      ) : !rows.length ? (
        <EmptyState title="صرف جایزه‌ای ثبت نشده است">
          <button className="op-btn primary" onClick={() => { write.reset(); setRedeeming(true); }}>صرف اولین جایزه</button>
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {rows.map((r) => (
            <div key={r.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={`/customers/${r.customerId}`}>{r.customerName}</Link> ← <b>{r.rewardName}</b>
                <small className="block">
                  {formatDateFa(r.createdAt)}
                  {r.cancelledAt && ` · لغو: ${formatDateFa(r.cancelledAt)}`}
                </small>
              </span>
              <span className="c-row">
                <span className="pill"><Points value={r.pointsSpent} /> امتیاز</span>
                <RedemptionStatus status={r.status} />
                {manage && r.status === 'COMPLETED' && (
                  <button className="op-btn" onClick={() => { write.reset(); setCancelling(r); }}>لغو</button>
                )}
              </span>
            </div>
          ))}
          <Pager meta={list.data.meta} onPage={setPage} />
        </section>
      )}

      {redeeming && (
        <Dialog title="صرف جایزه" close={() => setRedeeming(false)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              write.mutate(
                {
                  path: 'loyalty/redemptions',
                  body: { requestId: requestId(), customerId: field(f, 'customerId'), rewardId: field(f, 'rewardId') },
                },
                { onSuccess: () => setRedeeming(false) },
              );
            }}
          >
            <label className="full">
              مشتری
              <select name="customerId" required defaultValue="">
                <option value="" disabled>انتخاب کنید</option>
                {(customers.data?.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name} · امتیاز {c.pointsBalance}</option>
                ))}
              </select>
            </label>
            <label className="full">
              جایزه
              <select name="rewardId" required defaultValue="">
                <option value="" disabled>انتخاب کنید</option>
                {(rewards.data?.data ?? [])
                  .filter((r) => r.isActive && (r.stock === null || r.stock > 0))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} — {r.requiredPoints} امتیاز ({r.stock === null ? 'نامحدود' : `${r.stock} موجود`})
                    </option>
                  ))}
              </select>
            </label>
            <p className="full block">
              امتیاز لازم از موجودی قابل‌صرف کسر می‌شود؛ در صورت ناکافی بودن، خطا نمایش داده خواهد شد.
            </p>
            <CrmError error={write.error} />
            <div className="c-row end gap">
              <button type="button" className="op-btn" onClick={() => setRedeeming(false)}>انصراف</button>
              <button type="submit" className="op-btn primary" disabled={write.isPending}>صرف جایزه</button>
            </div>
          </form>
        </Dialog>
      )}

      {cancelling && (
        <Dialog title="لغوی صرف جایزه" close={() => setCancelling(null)}>
          <Alert>
            صرف «{cancelling.rewardName}» لغو و {cancelling.pointsSpent} امتیاز به مشتری بازمی‌گردد؛ موجودی جایزه هم افزایش می‌یابد. ادامه می‌دهید؟
          </Alert>
          <CrmError error={write.error} />
          <div className="c-row end gap" style={{ marginTop: 10 }}>
            <button className="op-btn" onClick={() => setCancelling(null)}>انصراف</button>
            <button
              className="op-btn primary"
              disabled={write.isPending}
              onClick={() =>
                write.mutate(
                  { path: `loyalty/redemptions/${cancelling.id}/cancel`, body: { requestId: requestId() } },
                  { onSuccess: () => setCancelling(null) },
                )
              }
            >
              تأیید لغو
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
