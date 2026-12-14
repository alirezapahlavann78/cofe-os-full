'use client';
import { useState } from 'react';
import { alertTypes, inventoryUnits, wasteReasons, type Batch, type InventoryAlert, type Paged } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, BranchPicker, NoBranches, WriteError, field, Dialog } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite, useBranch, query, requestId } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';

export default function ExpiryPage() {
  const { identity, role } = useCafeRole();
  const { branches, branch, query: branchQuery } = useBranch(identity);
  const [type, setType] = useState(''), [state, setState] = useState('open'), [stock, setStock] = useState('all'), [wasteBatch, setWasteBatch] = useState<Batch | null>(null);
  const alerts = useInventory<{ data: InventoryAlert[]; counts: Record<string, number> }>('inventory/alerts' + query({ branchId: branch?.id, type, state }));
  const batches = useInventory<Paged<Batch> & { summary: { expired: number; expiring: number } }>('inventory/batches' + query({ branchId: branch?.id, stock: stock === 'all' ? undefined : stock, limit: 100 }));
  const write = useInventoryWrite();
  const canRecord = role === 'CAFE_OWNER' || role === 'CAFE_MANAGER' || role === 'BARISTA';
  const refresh = () => write.mutate({ path: 'inventory/alerts/refresh' + query({ branchId: branch?.id }) });
  return (
    <>
      <PageHeader title="هشدارها و انقضا" subtitle="هشدارهای موجودی، انقضا، سفارش خرید باز، انتقال باز و مغایرت‌ها">
        <BranchPicker />
      </PageHeader>
      <Tabs />
      {branchQuery.isPending ? <Load query={branchQuery} /> : !branches.length ? <NoBranches /> : (
        <>
          <div className="inv-tools">
            <button className="op-btn primary" onClick={refresh} disabled={write.isPending}>{write.isPending ? 'در حال بررسی…' : 'بررسی و به‌روزرسانی هشدارها'}</button>
            <span className="c-row">
              {alerts.isSuccess && Object.entries(alerts.data.counts).map(([k, n]) => (
                <span className="pill" key={k}>{alertTypes[k] ?? k}: {toFa(n)}</span>
              ))}
            </span>
          </div>
          <WriteError error={write.error} />
          <div className="inv-tools">
            <select aria-label="نوع هشدار" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">همه انواع</option>
              {Object.entries(alertTypes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select aria-label="وضعیت هشدار" value={state} onChange={(e) => setState(e.target.value)}>
              <option value="open">باز</option><option value="acknowledged">تأییدشده</option><option value="resolved">رفع‌شده</option><option value="all">همه</option>
            </select>
          </div>
          {!alerts.isSuccess ? <Load query={alerts} /> : !alerts.data.data.length ? (
            <EmptyState title="هشداری با این فیلترها وجود ندارد"><span>با دکمه «بررسی و به‌روزرسانی هشدارها» هشدارها از وضعیت فعلی انبار ساخته می‌شوند.</span></EmptyState>
          ) : (
            <section className="surface c-list">
              {alerts.data.data.map((a) => (
                <div key={a.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
                  <span className="grow">
                    <span className="c-row"><span className={`inv-badge ${a.severity}`}>{a.severity}</span><strong>{a.title}</strong></span>
                    <small className="block">{alertTypes[a.type] ?? a.type} · {a.branch.name} · {formatDateFa(a.createdAt)}{a.detail ? ' · ' + a.detail : ''}</small>
                  </span>
                  {a.resolvedAt ? <span className="inv-badge ok">رفع‌شده</span> : (
                    <button
                      className="op-btn"
                      onClick={() => write.mutate({ path: 'inventory/alerts/' + a.id, method: 'PATCH', body: { archived: !a.acknowledgedAt } })}
                      disabled={write.isPending}
                    >
                      {a.acknowledgedAt ? 'لغو تأیید' : 'تأیید مشاهده'}
                    </button>
                  )}
                </div>
              ))}
            </section>
          )}
          <h2>بچ‌ها و انقضا</h2>
          <p className="surface padded"><small>هشدار انقضا فقط برای بچ‌هایی ساخته می‌شود که تاریخ انقضای ثبت‌شده دارند؛ برای مواد بدون بچ ادعای انقضا وجود ندارد. مهلت هشدار نزدیک انقضا از تنظیمات کافه خوانده می‌شود.</small></p>
          <div className="inv-tools">
            <select aria-label="وضعیت بچ" value={stock} onChange={(e) => setStock(e.target.value)}>
              <option value="all">همه بچ‌ها</option><option value="expiring">نزدیک انقضا</option><option value="expired">منقضی</option><option value="undated">بدون تاریخ</option>
            </select>
            {batches.isSuccess && <span className="pill">منقضی: {toFa(batches.data.summary.expired)} · نزدیک انقضا: {toFa(batches.data.summary.expiring)}</span>}
          </div>
          {!batches.isSuccess ? <Load query={batches} /> : !batches.data.data.length ? (
            <EmptyState title="بچی با این فیلتر وجود ندارد" />
          ) : (
            <section className="surface inv-table-wrap">
              <table className="ops-table">
                <thead><tr><th>کد بچ</th><th>ماده</th><th>شعبه</th><th>باقی‌مانده</th><th>دریافت</th><th>انقضا</th><th>وضعیت</th><th /></tr></thead>
                <tbody>
                  {batches.data.data.map((b) => (
                    <tr key={b.id}>
                      <td dir="ltr">{b.code}</td><td>{b.ingredient.name}</td><td>{b.branch.name}</td>
                      <td dir="ltr">{toFa(b.remainingQuantity)} {inventoryUnits[b.ingredient.baseUnit]}</td>
                      <td>{formatDateFa(b.receivedAt)}</td><td>{b.expiresAt ? formatDateFa(b.expiresAt) : 'بدون تاریخ'}</td>
                      <td><span className={`inv-badge ${b.status}`}>{b.status === 'expired' ? 'منقضی' : b.status === 'expiring' ? 'نزدیک انقضا' : b.status === 'fresh' ? 'تازه' : 'بدون تاریخ'}</span></td>
                      <td>{canRecord && Number(b.remainingQuantity) > 0 && <button className="op-btn" onClick={() => { write.reset(); setWasteBatch(b); }}>ثبت ضایعات</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {wasteBatch && (
            <Dialog title="ثبت ضایعات بچ" close={() => setWasteBatch(null)}>
              <form
                className="inv-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const quantity = field(f, 'quantity');
                  const unit = field(f, 'unit') as 'G' | 'KG' | 'ML' | 'L' | 'PIECE' | 'PACKAGE' | 'BOTTLE' | 'BAG';
                  if (!/^\d{1,12}(\.\d{1,4})?$/.test(quantity)) { alert('مقدار معتبر وارد کنید.'); return; }
                  if (!confirm('ضایعات از همین بچ کسر می‌شود. ادامه می‌دهید؟')) return;
                  write.mutate(
                    { path: 'inventory/waste', body: { requestId: requestId(), branchId: wasteBatch.branchId, ingredientId: wasteBatch.ingredientId, batchId: wasteBatch.id, quantity, unit, reason: field(f, 'reason'), description: field(f, 'description'), evidenceUrl: '' } },
                    { onSuccess: () => setWasteBatch(null) },
                  );
                }}
              >
                <p className="full">بچ <bdi dir="ltr">{wasteBatch.code}</bdi> · {wasteBatch.ingredient.name} · باقی‌مانده <bdi dir="ltr">{toFa(wasteBatch.remainingQuantity)} {inventoryUnits[wasteBatch.ingredient.baseUnit]}</bdi></p>
                <label>مقدار (واحد پایه)<input name="quantity" required dir="ltr" inputMode="decimal" /></label>
                <input type="hidden" name="unit" value={wasteBatch.ingredient.baseUnit} />
                <label>
                  دلیل
                  <select name="reason" defaultValue={wasteBatch.status === 'expired' ? 'EXPIRED' : 'SPOILED'}>
                    {Object.entries(wasteReasons).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
                <label className="full">توضیح<input name="description" required maxLength={500} /></label>
                <WriteError error={write.error} />
                <div className="full c-row">
                  <button className="op-btn primary" type="submit" disabled={write.isPending}>ثبت ضایعات</button>
                  <button className="op-btn" type="button" onClick={() => setWasteBatch(null)}>انصراف</button>
                </div>
              </form>
            </Dialog>
          )}
        </>
      )}
    </>
  );
}
