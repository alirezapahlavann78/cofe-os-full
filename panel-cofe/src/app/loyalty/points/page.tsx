'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Eraser, PlusCircle } from 'lucide-react';
import type { CustomerView, LoyaltyLedgerView, Paged } from '@cafe/contracts';
import { LEDGER_TYPES, ledgerTypeLabels } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Pager, Dialog, field, Alert } from '@/components/inventory/UI';
import { LoyaltyTabs, CrmError, LedgerType, Points } from '@/components/crm/UI';
import { query, requestId, useCrm, useCrmWrite } from '@/lib/api/crm';
import { formatDateFa } from '@/lib/i18n';

/** Points ledger: immutable history, manager adjustments and batch expiry. */
export default function LoyaltyPointsPage() {
  const { manage } = useCafeRole();
  const [type, setType] = useState('all');
  const [page, setPage] = useState(1);
  const [adjusting, setAdjusting] = useState(false);
  const [expiring, setExpiring] = useState(false);

  const ledger = useCrm<Paged<LoyaltyLedgerView>>(
    'loyalty/ledger' + query({ type: type === 'all' ? undefined : type, page, limit: 25 }),
  );
  const customers = useCrm<Paged<CustomerView>>(adjusting ? 'customers' + query({ limit: 100, status: 'ACTIVE' }) : null);
  const write = useCrmWrite();

  return (
    <>
      <PageHeader title="گردش امتیاز" subtitle="دفتر نوشتاری غیرقابل تغییر: کسب، صرف، انقضا، اصلاح دستی و بازگردانی استرداد">
        {manage && (
          <>
            <button className="op-btn" onClick={() => { write.reset(); setExpiring(true); }}>
              <Eraser size={16} /> اجرای انقضا
            </button>
            <button className="op-btn primary" onClick={() => { write.reset(); setAdjusting(true); }}>
              <PlusCircle size={16} /> اصلاح دستی امتیاز
            </button>
          </>
        )}
      </PageHeader>
      <LoyaltyTabs />

      <div className="inv-tools">
        <select aria-label="نوع رویداد" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
          <option value="all">همه رویدادها</option>
          {LEDGER_TYPES.map((t) => (
            <option key={t} value={t}>{ledgerTypeLabels[t]}</option>
          ))}
        </select>
      </div>

      {!ledger.isSuccess ? (
        <Load query={ledger} />
      ) : !ledger.data.data.length ? (
        <EmptyState title="رویداد امتیازی ثبت نشده است" />
      ) : (
        <section className="surface c-list">
          {ledger.data.data.map((e) => (
            <div key={e.id} className="c-row spread" style={{ padding: '11px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={`/customers/${e.customerId}`}>{e.customerName}</Link>
                <small className="block">
                  {e.reason || '—'} · {formatDateFa(e.createdAt)}
                  {e.expiresAt && <> · انقضا: {formatDateFa(e.expiresAt)}</>}
                </small>
              </span>
              <span className="c-row">
                <LedgerType type={e.type} />
                <b className={e.points >= 0 ? '' : 'c-neg'}>
                  <Points value={e.points} />
                </b>
                <small>
                  مانده بعد: <Points value={e.balanceAfter} />
                </small>
              </span>
            </div>
          ))}
          <Pager meta={ledger.data.meta} onPage={setPage} />
        </section>
      )}

      {adjusting && (
        <Dialog title="اصلاح دستی امتیاز" close={() => setAdjusting(false)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              write.mutate(
                {
                  path: 'loyalty/points/adjust',
                  body: {
                    requestId: requestId(),
                    customerId: field(f, 'customerId'),
                    points: Number(field(f, 'points')),
                    reason: field(f, 'reason'),
                  },
                },
                { onSuccess: () => setAdjusting(false) },
              );
            }}
          >
            <label className="full">
              مشتری
              <select name="customerId" required defaultValue="">
                <option value="" disabled>انتخاب کنید</option>
                {(customers.data?.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.phone ? ` (${c.phone})` : ''}</option>
                ))}
              </select>
            </label>
            <label>
              امتیاز (منفی = کسر)
              <input name="points" type="number" min={-1000000} max={1000000} required dir="ltr" />
            </label>
            <label>
              دلیل *
              <input name="reason" required maxLength={500} />
            </label>
            <p className="full block">
              کسر امتیاز به‌صورت FIFO از امتیازهای قابل‌صرف انجام می‌شود و موجودی هرگز منفی نمی‌شود.
            </p>
            <CrmError error={write.error} />
            <div className="c-row end gap">
              <button type="button" className="op-btn" onClick={() => setAdjusting(false)}>انصراف</button>
              <button type="submit" className="op-btn primary" disabled={write.isPending}>ثبت اصلاح</button>
            </div>
          </form>
        </Dialog>
      )}

      {expiring && (
        <Dialog title="اجرای انقضای امتیاز" close={() => setExpiring(false)}>
          <Alert>
            امتیازهایی که مهلت‌شان گذشته و هنوز صرف نشده‌اند برای همه حساب‌های این کافه انقضا می‌خورند. ادامه می‌دهید؟
          </Alert>
          <CrmError error={write.error} />
          <div className="c-row end gap" style={{ marginTop: 10 }}>
            <button className="op-btn" onClick={() => setExpiring(false)}>انصراف</button>
            <button
              className="op-btn primary"
              disabled={write.isPending}
              onClick={() =>
                write.mutate({ path: 'loyalty/points/expire', body: { requestId: requestId() } }, { onSuccess: () => setExpiring(false) })
              }
            >
              اجرا
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
