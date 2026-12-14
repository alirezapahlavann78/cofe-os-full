'use client';
import { useState } from 'react';
import { movementTypes, type Movement, type Paged, type StockResponse } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, BranchPicker, NoBranches, Pager, WriteError, UnitSelect } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite, useBranch, query, requestId } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';

const kinds = ['OPENING_BALANCE', 'MANUAL_INCREASE', 'MANUAL_DECREASE', 'STOCK_COUNT_ADJUSTMENT'] as const;
export default function AdjustmentsPage() {
  const { identity, manage } = useCafeRole();
  const { branches, branch, query: branchQuery } = useBranch(identity);
  const [page, setPage] = useState(1);
  const history2 = useInventory<Paged<Movement>>('inventory/movements' + query({ branchId: branch?.id, page, limit: 15 }));
  const ingredients = useInventory<Paged<{ id: string; name: string; code: string; baseUnit: 'G' | 'KG' | 'ML' | 'L' | 'PIECE' | 'PACKAGE' | 'BOTTLE' | 'BAG'; minStock: string }>>('inventory/ingredients?filter=active&limit=100');
  const stock = useInventory<StockResponse>('inventory/stock' + query({ branchId: branch?.id, limit: 100 }));
  const write = useInventoryWrite();
  const [ingredientId, setIngredient] = useState('');
  const [kind, setKind] = useState<string>('OPENING_BALANCE');
  const [allowNegative, setAllowNegative] = useState(false);
  const chosen = ingredients.data?.data.find((i) => i.id === ingredientId);
  const current = stock.data?.data.find((r) => r.ingredientId === ingredientId);
  const valid = branch && ingredients.isSuccess && ingredients.data.data.length > 0;
  return (
    <>
      <PageHeader title="اصلاح موجودی و انبارگردانی" subtitle="ثبت موجودی افتتاحیه، افزایش، کاهش و اصلاح شمارش با دلیل">
        <BranchPicker />
      </PageHeader>
      <Tabs />
      {branchQuery.isPending ? <Load query={branchQuery} /> : !branches.length ? <NoBranches /> : !valid ? <Load query={ingredients} /> : (
        <>
          {!manage && <p className="c-error" role="status">ثبت موجودی افتتاحیه و اصلاح انبارگردانی فقط برای مالک یا مدیر مجاز است؛ سایر نقش‌ها فقط می‌توانند افزایش/کاهش دستی ثبت کنند و کاهش با بهای واحد نیز نیازمند دسترسی مدیریت است.</p>}
          <section className="surface">
            <form
              className="inv-form"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const body: Record<string, unknown> = {
                  requestId: requestId(),
                  branchId: branch!.id,
                  ingredientId,
                  type: kind,
                  quantity: String(f.get('quantity') ?? '').trim(),
                  unit: String(f.get('unit') ?? chosen!.baseUnit),
                  allowNegative,
                  note: String(f.get('note') ?? '').trim(),
                };
                const cost = String(f.get('unitCost') ?? '').trim();
                if (cost) body.unitCost = cost;
                if (kind === 'STOCK_COUNT_ADJUSTMENT' && !confirm(`شمارش فیزیکی با موجودی سیستم مقایسه و اختلاف ثبت می‌شود. ادامه می‌دهید؟`)) return;
                write.mutate(
                  { path: 'inventory/adjustments', body },
                  {
                    onSuccess: () => {
                      setAllowNegative(false);
                      (e.target as HTMLFormElement).reset();
                    },
                  },
                );
              }}
            >
              <label>
                ماده اولیه
                <select required value={ingredientId} onChange={(e) => setIngredient(e.target.value)}>
                  <option value="">انتخاب کنید</option>
                  {ingredients.data!.data.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.code})</option>)}
                </select>
              </label>
              <label>
                نوع عملیات
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  {kinds.map((k) => <option key={k} value={k}>{movementTypes[k]}</option>)}
                </select>
              </label>
              <label>
                مقدار ({kind === 'STOCK_COUNT_ADJUSTMENT' ? 'شمارش فیزیکی' : 'به واحد انتخابی'})
                <input name="quantity" required dir="ltr" inputMode="decimal" pattern="[0-9]{1,12}([.][0-9]{1,4})?" placeholder={kind === 'STOCK_COUNT_ADJUSTMENT' ? 'مثلاً 1500' : 'مثلاً 2.5'} />
              </label>
              {chosen ? <UnitSelect baseUnit={chosen.baseUnit} /> : <label>واحد<input name="unit" disabled placeholder="ابتدا ماده" /></label>}
              <label>
                بهای واحد (اختیاری، برای افزایش/افتتاحیه)
                <input name="unitCost" dir="ltr" inputMode="decimal" pattern="[0-9]{1,9}([.][0-9]{1,4})?" placeholder="مثلاً 0.05" />
              </label>
              <label className="full">دلیل / یادداشت<input name="note" maxLength={500} required /></label>
              {chosen && <p className="full">موجودی فعلی این ماده در شعبه: <bdi dir="ltr">{current ? `${toFa(current.quantity)} ${current.unit}` : 'بدون موجودی ثبت‌شده'}</bdi> · واحد پایه {chosen.baseUnit === 'G' ? 'گرم' : chosen.baseUnit === 'KG' ? 'کیلوگرم' : chosen.baseUnit === 'ML' ? 'میلی‌لیتر' : chosen.baseUnit === 'L' ? 'لیتر' : chosen.baseUnit}</p>}
              <label className="check full"><input type="checkbox" checked={allowNegative} onChange={(e) => setAllowNegative(e.target.checked)} /> اجازه موجودی منفی (فقط اگر سیاست کافه «با تأیید مدیر» باشد و نقش شما مالک/مدیر باشد)</label>
              <WriteError error={write.error} />
              {write.isSuccess && <p className="full c-error" role="status">سند با موفقیت ثبت شد.</p>}
              <div className="full"><button type="submit" className="op-btn primary" disabled={write.isPending || !ingredientId}>{write.isPending ? 'در حال ثبت…' : 'ثبت سند'}</button></div>
            </form>
          </section>
          <h2>سابقه اصلاح‌ها</h2>
          {!history2.isSuccess ? <Load query={history2} /> : !history2.data.data.length ? <EmptyState title="هنوز سندی ثبت نشده است" /> : (
            <section className="surface inv-table-wrap">
              <table className="ops-table">
                <thead><tr><th>نوع</th><th>ماده</th><th>مقدار</th><th>مانده</th><th>بهای واحد</th><th>یادداشت</th><th>زمان</th></tr></thead>
                <tbody>
                  {history2.data.data.filter((m) => ['OPENING_BALANCE', 'MANUAL_INCREASE', 'MANUAL_DECREASE', 'STOCK_COUNT_ADJUSTMENT', 'REVERSAL', 'WASTE'].includes(m.type)).map((m) => (
                    <tr key={m.id}>
                      <td><span className="inv-badge">{movementTypes[m.type]}</span></td>
                      <td>{m.ingredient.name}</td>
                      <td dir="ltr">{toFa(m.quantity)} {m.ingredient.baseUnit}</td>
                      <td dir="ltr">{toFa(m.balanceAfter)}</td>
                      <td>{m.unitCost && Number(m.unitCost) > 0 ? formatMoney(m.unitCost, branch?.currency) : '—'}</td>
                      <td>{m.note || '—'}</td>
                      <td>{formatDateFa(m.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <Pager meta={history2.data?.meta ?? { page: 1, totalPages: 1, total: 0 }} onPage={setPage} />
        </>
      )}
    </>
  );
}
