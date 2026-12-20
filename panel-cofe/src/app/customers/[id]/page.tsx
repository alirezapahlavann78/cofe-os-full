'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { CustomerOrderView, CustomerView, MembershipTierView, Paged, TierHistoryView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader } from '@/components/orders/OrderViews';
import { Load, Pager, Dialog, field, Alert } from '@/components/inventory/UI';
import { CustomersTabs, CrmError, StatusPill, TierReason, Points, Stat } from '@/components/crm/UI';
import { query, requestId, useCrm, useCrmWrite } from '@/lib/api/crm';
import { formatDateFa } from '@/lib/i18n';

/** Customer profile: statistics, points, tier, order history and manager actions. */
export default function CustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { manage } = useCafeRole();
  const [tab, setTab] = useState<'orders' | 'tiers'>('orders');
  const [orderPage, setOrderPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState<null | 'ACTIVE' | 'INACTIVE'>(null);
  const [tierDialog, setTierDialog] = useState(false);

  const customer = useCrm<CustomerView>(`customers/${id}`);
  const orders = useCrm<Paged<CustomerOrderView>>(tab === 'orders' ? `customers/${id}/orders` + query({ page: orderPage, limit: 10 }) : null);
  const tiers = useCrm<TierHistoryView[]>(tab === 'tiers' ? `customers/${id}/tier` : null);
  const tierList = useCrm<{ data: MembershipTierView[] }>(tierDialog ? 'loyalty/tiers' : null);
  const write = useCrmWrite();

  if (customer.isPending || customer.isError) return <Load query={customer} />;
  const c = customer.data;

  return (
    <>
      <PageHeader title={c.name} subtitle={`پروفایل مشتری · ثبت‌نام ${formatDateFa(c.createdAt)}`}>
        <button className="op-btn" onClick={() => { write.reset(); setEditing(true); }}>ویرایش پروفایل</button>
        {manage && (
          <button className="op-btn" onClick={() => { write.reset(); setConfirmStatus(c.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'); }}>
            {c.status === 'ACTIVE' ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
          </button>
        )}
        {manage && (
          <button className="op-btn primary" onClick={() => { write.reset(); setTierDialog(true); }}>تغییر سطح</button>
        )}
      </PageHeader>
      <CustomersTabs />

      <div className="inv-kpis">
        <Stat label="وضعیت" value={<StatusPill status={c.status} />} />
        <Stat label="تعداد سفارش" value={c.stats.orderCount} />
        <Stat label="مبلغ کل خرید" value={<bdi dir="ltr">{c.stats.totalSpend}</bdi>} />
        <Stat label="میانگین سبد" value={<bdi dir="ltr">{c.stats.averageOrderValue}</bdi>} />
        <Stat label="آخرین سفارش" value={c.stats.lastOrderAt ? formatDateFa(c.stats.lastOrderAt) : '—'} />
        <Stat label="محصول محبوب" value={c.stats.favoriteProductName ?? '—'} />
        <Stat label="شعبه ترجیحی" value={c.stats.preferredBranchName ?? '—'} />
        <Stat label="امتیاز وفاداری" value={<Points value={c.pointsBalance} />} hint={c.tierName ? `سطح: ${c.tierName}` : 'بدون سطح'} />
      </div>

      <div className="surface" style={{ padding: '14px 18px', marginBottom: 14 }}>
        <div className="c-row spread">
          <span className="c-row">
            <bdi dir="ltr">{c.phone ?? '— بدون تلفن'}</bdi>
            {c.email && <> · <bdi dir="ltr">{c.email}</bdi></>}
          </span>
          <span className="c-row">
            {c.tags.length > 0 && <span className="pill">{c.tags.join('، ')}</span>}
          </span>
        </div>
        {c.notes && <p style={{ marginTop: 8 }}>{c.notes}</p>}
      </div>

      <nav className="menu-tabs" aria-label="سوابق مشتری">
        <button className={tab === 'orders' ? 'on' : ''} onClick={() => setTab('orders')}>سوابق سفارش</button>
        <button className={tab === 'tiers' ? 'on' : ''} onClick={() => setTab('tiers')}>تاریخچه سطح</button>
      </nav>

      {tab === 'orders' ? (
        !orders.isSuccess ? (
          <Load query={orders} />
        ) : !orders.data.data.length ? (
          <p className="c-empty">سفارشی برای این مشتری ثبت نشده است.</p>
        ) : (
          <section className="surface c-list">
            {orders.data.data.map((o) => (
              <div key={o.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
                <span className="grow">
                  <Link href={`/orders/${o.id}`}>
                    <bdi dir="ltr">#{o.id.slice(-8)}</bdi> · {o.branchName ?? '—'} · {o.channel ?? ''}
                  </Link>
                  <small className="block">
                    {formatDateFa(o.createdAt)} · وضعیت: {o.status} · پرداخت: {o.paymentStatus}
                    {Number(o.refundedAmount) > 0 && <> · استرداد: <bdi dir="ltr">{o.refundedAmount}</bdi></>}
                  </small>
                  <small className="block">
                    {o.items.map((i) => `${i.productName} ×${i.quantity}`).join('، ')}
                  </small>
                </span>
                <bdi dir="ltr">{o.total} {o.currency}</bdi>
              </div>
            ))}
            <Pager meta={orders.data.meta} onPage={setOrderPage} />
          </section>
        )
      ) : !tiers.isSuccess ? (
        <Load query={tiers} />
      ) : !tiers.data.length ? (
        <p className="c-empty">هنوز تغییر سطحی ثبت نشده است.</p>
      ) : (
        <section className="surface c-list">
          {tiers.data.map((t) => (
            <div key={t.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span>
                {t.fromTierName ?? 'بدون سطح'} ← <b>{t.toTierName ?? 'بدون سطح'}</b>
                <small className="block">{formatDateFa(t.createdAt)}{t.validUntil && ` · معتبر تا ${formatDateFa(t.validUntil)}`}</small>
              </span>
              <TierReason reason={t.reason} />
            </div>
          ))}
        </section>
      )}

      {editing && (
        <Dialog title="ویرایش پروفایل" close={() => setEditing(false)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const tags = field(f, 'tags').split(',').map((t) => t.trim()).filter(Boolean);
              write.mutate(
                {
                  path: `customers/${id}`,
                  method: 'PUT',
                  body: {
                    requestId: requestId(),
                    name: field(f, 'name'),
                    phone: field(f, 'phone') || undefined,
                    email: field(f, 'email') || undefined,
                    notes: field(f, 'notes'),
                    tags,
                  },
                },
                { onSuccess: () => setEditing(false) },
              );
            }}
          >
            <label className="full">
              نام *
              <input name="name" required maxLength={120} defaultValue={c.name} />
            </label>
            <label>
              تلفن
              <input name="phone" maxLength={30} dir="ltr" defaultValue={c.phone ?? ''} />
            </label>
            <label>
              ایمیل
              <input name="email" type="email" maxLength={200} dir="ltr" defaultValue={c.email ?? ''} />
            </label>
            <label className="full">
              برچسب‌ها (جداشده با ویرگول)
              <input name="tags" maxLength={300} defaultValue={c.tags.join(', ')} />
            </label>
            <label className="full">
              یادداشت
              <textarea name="notes" maxLength={2000} rows={3} defaultValue={c.notes} />
            </label>
            <CrmError error={write.error} />
            <div className="c-row end gap">
              <button type="button" className="op-btn" onClick={() => setEditing(false)}>انصراف</button>
              <button type="submit" className="op-btn primary" disabled={write.isPending}>ذخیره</button>
            </div>
          </form>
        </Dialog>
      )}

      {confirmStatus && (
        <Dialog title={confirmStatus === 'INACTIVE' ? 'غیرفعال‌سازی مشتری' : 'فعال‌سازی مشتری'} close={() => setConfirmStatus(null)}>
          <Alert>
            {confirmStatus === 'INACTIVE'
              ? 'مشتری غیرفعال دیگر نمی‌تواند امتیاز بگیرد یا جایزه صرف کند. ادامه می‌دهید؟'
              : 'مشتری دوباره فعال می‌شود. ادامه می‌دهید؟'}
          </Alert>
          <CrmError error={write.error} />
          <div className="c-row end gap" style={{ marginTop: 10 }}>
            <button className="op-btn" onClick={() => setConfirmStatus(null)}>انصراف</button>
            <button
              className="op-btn primary"
              disabled={write.isPending}
              onClick={() =>
                write.mutate(
                  { path: `customers/${id}/status`, method: 'PATCH', body: { requestId: requestId(), status: confirmStatus } },
                  { onSuccess: () => setConfirmStatus(null) },
                )
              }
            >
              تأیید
            </button>
          </div>
        </Dialog>
      )}

      {tierDialog && (
        <Dialog title="تغییر سطح عضویت (دستی)" close={() => setTierDialog(false)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const tierId = field(f, 'tierId') || null;
              write.mutate(
                { path: `customers/${id}/tier`, body: { requestId: requestId(), tierId } },
                { onSuccess: () => setTierDialog(false) },
              );
            }}
          >
            <label className="full">
              سطح
              <select name="tierId" defaultValue="">
                <option value="">بدون سطح</option>
                {(tierList.data?.data ?? []).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
            <p className="block">
              تغییر دستی با دلیل «دستی» ثبت می‌شود و در بازمحاسبه خودکار بعدی، بر اساس آمار واقعی اصلاح خواهد شد.
            </p>
            <CrmError error={write.error} />
            <div className="c-row end gap">
              <button type="button" className="op-btn" onClick={() => setTierDialog(false)}>انصراف</button>
              <button type="submit" className="op-btn primary" disabled={write.isPending}>ثبت سطح</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
