'use client';
import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import type { RewardView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Dialog, field, Alert } from '@/components/inventory/UI';
import { LoyaltyTabs, CrmError, Points, Stat } from '@/components/crm/UI';
import { requestId, useCrm, useCrmWrite } from '@/lib/api/crm';
import { formatDateFa } from '@/lib/i18n';

/** Rewards catalog: create/edit/activate with stock — never a financial transaction. */
export default function LoyaltyRewardsPage() {
  const { manage } = useCafeRole();
  const [dialog, setDialog] = useState<null | { mode: 'create' } | { mode: 'edit'; reward: RewardView }>(null);
  const [toggling, setToggling] = useState<RewardView | null>(null);
  const list = useCrm<{ data: RewardView[] }>('loyalty/rewards');
  const write = useCrmWrite();

  const rewards = list.data?.data ?? [];

  return (
    <>
      <PageHeader title="جایزه‌ها" subtitle="کاتالوگ جوایز با امتیاز لازم — بدون درگاه پرداخت و بدون تراکنش مالی">
        {manage && (
          <button className="op-btn primary" onClick={() => { write.reset(); setDialog({ mode: 'create' }); }}>
            <Plus size={17} /> جایزه جدید
          </button>
        )}
      </PageHeader>
      <LoyaltyTabs />

      <div className="inv-kpis">
        <Stat label="تعداد جوایز" value={rewards.length} />
        <Stat label="فعال" value={rewards.filter((r) => r.isActive).length} />
        <Stat label="کم‌موجودی (≤۳)" value={rewards.filter((r) => r.stock !== null && r.stock <= 3).length} />
      </div>

      {!list.isSuccess ? (
        <Load query={list} />
      ) : !rewards.length ? (
        <EmptyState title="جایزه‌ای ثبت نشده است">
          {manage && (
            <button className="op-btn primary" onClick={() => { write.reset(); setDialog({ mode: 'create' }); }}>اولین جایزه</button>
          )}
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {rewards.map((r) => (
            <div key={r.id} className="c-row spread" style={{ padding: '13px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <b>{r.name}</b> {!r.isActive && <span className="pill off">غیرفعال</span>}
                <small className="block">
                  {r.description || 'بدون توضیح'}
                  {r.expiresAt && <> · مهلت: {formatDateFa(r.expiresAt)}</>}
                  {' · '}صرف‌شده: {r.redeemedCount} بار
                </small>
              </span>
              <span className="c-row">
                <span className="pill"><Points value={r.requiredPoints} /> امتیاز</span>
                <span className="pill">{r.stock === null ? 'نامحدود' : `${r.stock} عدد`}</span>
                {manage && (
                  <>
                    <button className="op-btn" aria-label="ویرایش" onClick={() => { write.reset(); setDialog({ mode: 'edit', reward: r }); }}>
                      <Pencil size={15} />
                    </button>
                    <button className="op-btn" onClick={() => { write.reset(); setToggling(r); }}>
                      {r.isActive ? 'غیرفعال' : 'فعال'}
                    </button>
                  </>
                )}
              </span>
            </div>
          ))}
        </section>
      )}

      {dialog && (
        <Dialog title={dialog.mode === 'edit' ? 'ویرایش جایزه' : 'جایزه جدید'} close={() => setDialog(null)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const stockRaw = field(f, 'stock');
              write.mutate(
                {
                  path: dialog.mode === 'edit' ? `loyalty/rewards/${dialog.reward.id}` : 'loyalty/rewards',
                  method: dialog.mode === 'edit' ? 'PUT' : 'POST',
                  body: {
                    requestId: requestId(),
                    name: field(f, 'name'),
                    description: field(f, 'description') || undefined,
                    requiredPoints: Number(field(f, 'requiredPoints')),
                    stock: stockRaw === '' ? null : Number(stockRaw),
                    isActive: dialog.mode === 'edit' ? dialog.reward.isActive : undefined,
                    expiresAt: field(f, 'expiresAt') || undefined,
                  },
                },
                { onSuccess: () => setDialog(null) },
              );
            }}
          >
            <label className="full">
              نام *
              <input name="name" required maxLength={120} defaultValue={dialog.mode === 'edit' ? dialog.reward.name : ''} />
            </label>
            <label className="full">
              توضیح
              <input name="description" maxLength={2000} defaultValue={dialog.mode === 'edit' ? dialog.reward.description : ''} />
            </label>
            <label>
              امتیاز لازم *
              <input name="requiredPoints" type="number" min={1} required defaultValue={dialog.mode === 'edit' ? dialog.reward.requiredPoints : 100} />
            </label>
            <label>
              موجودی (خالی = نامحدود)
              <input name="stock" type="number" min={0} dir="ltr" defaultValue={dialog.mode === 'edit' ? (dialog.reward.stock ?? '') : ''} />
            </label>
            <label>
              مهلت (اختیاری)
              <input name="expiresAt" type="date" defaultValue={dialog.mode === 'edit' && dialog.reward.expiresAt ? dialog.reward.expiresAt.slice(0, 10) : ''} />
            </label>
            <CrmError error={write.error} />
            <div className="c-row end gap">
              <button type="button" className="op-btn" onClick={() => setDialog(null)}>انصراف</button>
              <button type="submit" className="op-btn primary" disabled={write.isPending}>ذخیره</button>
            </div>
          </form>
        </Dialog>
      )}

      {toggling && (
        <Dialog title={toggling.isActive ? 'غیرفعال‌سازی جایزه' : 'فعال‌سازی جایزه'} close={() => setToggling(null)}>
          <Alert>
            {toggling.isActive
              ? 'جایزه غیرفعال دیگر قابل صرف نیست؛ سوابق قبلی دست‌نخورده می‌مانند. ادامه می‌دهید؟'
              : 'جایزه دوباره قابل صرف می‌شود. ادامه می‌دهید؟'}
          </Alert>
          <CrmError error={write.error} />
          <div className="c-row end gap" style={{ marginTop: 10 }}>
            <button className="op-btn" onClick={() => setToggling(null)}>انصراف</button>
            <button
              className="op-btn primary"
              disabled={write.isPending}
              onClick={() =>
                write.mutate(
                  {
                    path: `loyalty/rewards/${toggling.id}/status`,
                    method: 'PATCH',
                    body: { requestId: requestId(), isActive: !toggling.isActive },
                  },
                  { onSuccess: () => setToggling(null) },
                )
              }
            >
              تأیید
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
