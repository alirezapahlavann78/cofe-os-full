'use client';
import { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus } from 'lucide-react';
import type { MembershipTierView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Dialog, field } from '@/components/inventory/UI';
import { LoyaltyTabs, CrmError } from '@/components/crm/UI';
import { requestId, useCrm, useCrmWrite } from '@/lib/api/crm';

type TierList = { data: MembershipTierView[] };

/** Membership tiers: qualification requirements, benefits and ordering (manager config). */
export default function LoyaltyTiersPage() {
  const { manage } = useCafeRole();
  const [dialog, setDialog] = useState<null | { mode: 'create' } | { mode: 'edit'; tier: MembershipTierView }>(null);
  const [reorderBusy, setReorderBusy] = useState(false);
  const list = useCrm<TierList>('loyalty/tiers');
  const write = useCrmWrite();

  const tiers = list.data?.data ?? [];

  async function move(index: number, dir: -1 | 1) {
    const next = [...tiers];
    const j = index + dir;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    setReorderBusy(true);
    write.mutate(
      { path: 'loyalty/tiers/reorder', method: 'PUT', body: { requestId: requestId(), ids: next.map((t) => t.id) } },
      { onSettled: () => setReorderBusy(false) },
    );
  }

  return (
    <>
      <PageHeader title="سطح‌های عضویت" subtitle="سطح‌بندی برنز/نقره/طلا با شرایط واقعی خرید — صعود و نزول خودکار در سمت سرور">
        {manage && (
          <button className="op-btn primary" onClick={() => { write.reset(); setDialog({ mode: 'create' }); }}>
            <Plus size={17} /> سطح جدید
          </button>
        )}
      </PageHeader>
      <LoyaltyTabs />

      {!list.isSuccess ? (
        <Load query={list} />
      ) : !tiers.length ? (
        <EmptyState title="سطحی تعریف نشده است">
          {manage && (
            <button className="op-btn primary" onClick={() => { write.reset(); setDialog({ mode: 'create' }); }}>اولین سطح</button>
          )}
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {tiers.map((t, i) => (
            <div key={t.id} className="c-row spread" style={{ padding: '13px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <b>{t.name}</b> {!t.isActive && <span className="pill off">غیرفعال</span>}
                <small className="block">
                  حداقل خرید: <bdi dir="ltr">{t.minSpend}</bdi> · حداقل سفارش: {t.minOrders} سفارش
                  {t.validityDays > 0 && <> · اعتبار: {t.validityDays} روز</>}
                </small>
                {t.benefits.length > 0 && <small className="block">مزایا: {t.benefits.join('، ')}</small>}
              </span>
              {manage && (
                <span className="c-row">
                  <button className="op-btn" aria-label="بالا" disabled={i === 0 || reorderBusy} onClick={() => void move(i, -1)}>
                    <ArrowUp size={15} />
                  </button>
                  <button className="op-btn" aria-label="پایین" disabled={i === tiers.length - 1 || reorderBusy} onClick={() => void move(i, 1)}>
                    <ArrowDown size={15} />
                  </button>
                  <button className="op-btn" aria-label="ویرایش" onClick={() => { write.reset(); setDialog({ mode: 'edit', tier: t }); }}>
                    <Pencil size={15} />
                  </button>
                </span>
              )}
            </div>
          ))}
        </section>
      )}
      <CrmError error={write.error} />

      {dialog && (
        <Dialog title={dialog.mode === 'edit' ? 'ویرایش سطح' : 'سطح جدید'} close={() => setDialog(null)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const benefits = field(f, 'benefits').split('\n').map((b) => b.trim()).filter(Boolean);
              write.mutate(
                {
                  path: dialog.mode === 'edit' ? `loyalty/tiers/${dialog.tier.id}` : 'loyalty/tiers',
                  method: dialog.mode === 'edit' ? 'PUT' : 'POST',
                  body: {
                    requestId: requestId(),
                    name: field(f, 'name'),
                    minSpend: field(f, 'minSpend'),
                    minOrders: Number(field(f, 'minOrders')),
                    validityDays: Number(field(f, 'validityDays')),
                    benefits,
                    sortOrder: dialog.mode === 'edit' ? dialog.tier.sortOrder : undefined,
                    isActive: dialog.mode === 'edit' ? dialog.tier.isActive : undefined,
                  },
                },
                { onSuccess: () => setDialog(null) },
              );
            }}
          >
            <label className="full">
              نام *
              <input name="name" required maxLength={80} defaultValue={dialog.mode === 'edit' ? dialog.tier.name : ''} />
            </label>
            <label>
              حداقل خرید (مبلغ کل)
              <input name="minSpend" required dir="ltr" pattern="\d+(\.\d+)?" defaultValue={dialog.mode === 'edit' ? dialog.tier.minSpend : '0.00'} />
            </label>
            <label>
              حداقل تعداد سفارش
              <input name="minOrders" type="number" min={0} required defaultValue={dialog.mode === 'edit' ? dialog.tier.minOrders : 0} />
            </label>
            <label>
              اعتبار (روز، ۰ = دائمی)
              <input name="validityDays" type="number" min={0} max={3650} required defaultValue={dialog.mode === 'edit' ? dialog.tier.validityDays : 0} />
            </label>
            <label className="full">
              مزایا (هر خط یک مورد)
              <textarea name="benefits" rows={3} defaultValue={dialog.mode === 'edit' ? dialog.tier.benefits.join('\n') : ''} />
            </label>
            <CrmError error={write.error} />
            <div className="c-row end gap">
              <button type="button" className="op-btn" onClick={() => setDialog(null)}>انصراف</button>
              <button type="submit" className="op-btn primary" disabled={write.isPending}>ذخیره</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
