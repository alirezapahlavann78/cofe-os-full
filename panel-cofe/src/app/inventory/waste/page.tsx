'use client';
import { useState } from 'react';
import { inventoryUnits, wasteReasons, type Batch, type Paged, type StockResponse, type WasteRecord } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, BranchPicker, NoBranches, Pager, WriteError, UnitSelect, field } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite, useBranch, query, requestId } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';

const REASONS = ['EXPIRED', 'SPOILED', 'PREPARATION_ERROR', 'DAMAGED', 'SPILLAGE', 'QUALITY_REJECTION', 'OTHER'];
export default function WastePage() {
  const { identity, role } = useCafeRole();
  const { branches, branch, query: branchQuery } = useBranch(identity);
  const [page, setPage] = useState(1), [reason, setReason] = useState('');
  const [ingredientId, setIngredient] = useState(''), [batchId, setBatch] = useState('');
  const canRecord = role === 'CAFE_OWNER' || role === 'CAFE_MANAGER' || role === 'BARISTA';
  const list = useInventory<Paged<WasteRecord> & { byReason: { reason: string; quantity: string; count: number }[] }>('inventory/waste' + query({ branchId: branch?.id, reason, page, limit: 20 }));
  const ingredients = useInventory<Paged<{ id: string; name: string; code: string; baseUnit: 'G' | 'KG' | 'ML' | 'L' | 'PIECE' | 'PACKAGE' | 'BOTTLE' | 'BAG' }>>('inventory/ingredients?filter=active&limit=100');
  const stock = useInventory<StockResponse>('inventory/stock' + query({ branchId: branch?.id, ingredientId: ingredientId || undefined }));
  const batches = useInventory<Paged<Batch>>('inventory/batches' + query({ branchId: branch?.id, ingredientId: ingredientId || undefined, limit: 100 }));
  const write = useInventoryWrite();
  const chosen = ingredients.data?.data.find((i) => i.id === ingredientId);
  const row = stock.data?.data.find((r) => r.ingredientId === ingredientId);
  return (
    <>
      <PageHeader title="ضایعات" subtitle="ثبت و پیگیری مواد از دست‌رفته با دلیل و سند انبار">
        <BranchPicker />
      </PageHeader>
      <Tabs />
      {branchQuery.isPending ? <Load query={branchQuery} /> : !branches.length ? <NoBranches /> : (
        <>
          {canRecord && ingredients.isSuccess && ingredients.data.data.length > 0 && (
            <section className="surface">
              <form
                className="inv-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const quantity = field(f, 'quantity');
                  if (!/^\d{1,12}(\.\d{1,4})?$/.test(quantity)) { alert('مقدار باید عدد مثبت با حداکثر ۴ رقم اعشار باشد.'); return; }
                  if (!confirm('ثبت ضایعات موجودی را کاهش می‌دهد و سند آن در گردش کالا ثبت می‌شود. ادامه می‌دهید؟')) return;
                  write.mutate(
                    {
                      path: 'inventory/waste',
                      body: {
                        requestId: requestId(), branchId: branch!.id, ingredientId, quantity,
                        unit: field(f, 'unit'), reason: field(f, 'reason'), description: field(f, 'description'),
                        evidenceUrl: field(f, 'evidenceUrl'), ...(batchId && { batchId }),
                      },
                    },
                    { onSuccess: () => { setBatch(''); (e.target as HTMLFormElement).reset(); setIngredient(''); } },
                  );
                }}
              >
                <label>
                  ماده اولیه
                  <select required value={ingredientId} onChange={(e) => { setIngredient(e.target.value); setBatch(''); }}>
                    <option value="">انتخاب کنید</option>
                    {ingredients.data.data.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.code})</option>)}
                  </select>
                </label>
                <label>مقدار<input name="quantity" required dir="ltr" inputMode="decimal" /></label>
                {chosen ? <UnitSelect baseUnit={chosen.baseUnit} /> : <label>واحد<input name="unit" disabled /></label>}
                <label>
                  دلیل
                  <select name="reason" required defaultValue="SPOILED">
                    {REASONS.map((r) => <option key={r} value={r}>{wasteReasons[r]}</option>)}
                  </select>
                </label>
                <label>
                  بچ (اختیاری)
                  <select value={batchId} onChange={(e) => setBatch(e.target.value)}>
                    <option value="">بدون بچ مشخص (FEFO)</option>
                    {(batches.data?.data ?? []).filter((b) => Number(b.remainingQuantity) > 0).map((b) => (
                      <option key={b.id} value={b.id}>{b.code} · باقی‌مانده {toFa(b.remainingQuantity)} · {b.expiresAt ? formatDateFa(b.expiresAt) : 'بدون انقضا'}</option>
                    ))}
                  </select>
                </label>
                <label className="full">توضیح<input name="description" maxLength={500} required /></label>
                <label className="full">نشانی تصویر شواهد (اختیاری)<input name="evidenceUrl" type="url" dir="ltr" maxLength={1000} placeholder="https://…" /></label>
                {chosen && <p className="full">موجودی فعلی: <bdi dir="ltr">{row ? `${toFa(row.quantity)} ${row.unit}` : 'بدون موجودی ثبت‌شده'}</bdi></p>}
                <WriteError error={write.error} />
                {write.isSuccess && <p className="full" role="status">ضایعات ثبت شد.</p>}
                <div className="full"><button type="submit" className="op-btn primary" disabled={write.isPending || !ingredientId}>{write.isPending ? 'در حال ثبت…' : 'ثبت ضایعات'}</button></div>
              </form>
            </section>
          )}
          {!canRecord && <p className="c-error" role="status">ثبت ضایعات برای نقش شما مجاز نیست؛ سابقه قابل مشاهده است.</p>}
          <div className="inv-tools">
            <select aria-label="دلیل ضایعات" value={reason} onChange={(e) => { setReason(e.target.value); setPage(1); }}>
              <option value="">همه دلایل</option>
              {REASONS.map((r) => <option key={r} value={r}>{wasteReasons[r]}</option>)}
            </select>
            {list.isSuccess && list.data.byReason.length > 0 && (
              <span className="c-row">
                {list.data.byReason.map((g) => <span className="pill" key={g.reason}>{wasteReasons[g.reason] ?? g.reason}: {toFa(g.quantity)} ({toFa(g.count)})</span>)}
              </span>
            )}
          </div>
          {!list.isSuccess ? <Load query={list} /> : !list.data.data.length ? (
            <EmptyState title="ضایعاتی ثبت نشده است" />
          ) : (
            <section className="surface inv-table-wrap">
              <table className="ops-table">
                <thead><tr><th>ماده</th><th>شعبه</th><th>مقدار</th><th>معادل پایه</th><th>دلیل</th><th>توضیح</th><th>بچ</th><th>زمان</th></tr></thead>
                <tbody>
                  {list.data.data.map((w) => (
                    <tr key={w.id}>
                      <td>{w.ingredient.name}</td><td>{w.branch.name}</td>
                      <td dir="ltr">{toFa(w.quantity)} {inventoryUnits[w.unit]}</td>
                      <td dir="ltr">{toFa(w.baseQuantity)} {inventoryUnits[w.ingredient.baseUnit]}</td>
                      <td><span className="inv-badge">{wasteReasons[w.reason] ?? w.reason}</span></td>
                      <td>{w.description}</td><td dir="ltr">{w.batch?.code ?? '—'}</td><td>{formatDateFa(w.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <Pager meta={list.data?.meta ?? { page: 1, totalPages: 1, total: 0 }} onPage={setPage} />
        </>
      )}
    </>
  );
}
