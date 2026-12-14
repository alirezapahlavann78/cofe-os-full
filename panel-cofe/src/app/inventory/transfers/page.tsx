'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { inventoryUnits, transferStatusLabels, type Branch, type Ingredient, type Paged, type StockResponse, type StockTransfer } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, Dialog, WriteError, Pager, BranchPicker, field } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite, useBranch, query, requestId } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';

interface Row { ingredientId: string; quantity: string; unit: string }
export default function TransfersPage() {
  const { manage, identity } = useCafeRole();
  const { branch } = useBranch(identity);
  const [filter, setFilter] = useState(''), [page, setPage] = useState(1), [creating, setCreating] = useState(false);
  const [fromBranchId, setFrom] = useState(''), [toBranchId, setTo] = useState(''), [lines, setLines] = useState<Row[]>([{ ingredientId: '', quantity: '', unit: 'G' }]);
  const list = useInventory<Paged<StockTransfer>>('inventory/transfers' + query({ branchId: branch?.id, filter, page, limit: 20 }));
  const allBranches = useInventory<Branch[]>('inventory/branches/all');
  const ingredients = useInventory<Paged<Ingredient>>('inventory/ingredients?filter=active&limit=100');
  const source = fromBranchId || branch?.id || '';
  const sourceStock = useInventory<StockResponse>(source ? 'inventory/stock' + query({ branchId: source, limit: 100 }) : null);
  const write = useInventoryWrite();
  const active = (allBranches.data ?? []).filter((b) => b.isActive);
  return (
    <>
      <PageHeader title="انتقال بین شعب" subtitle="ارسال، تأیید، خروج از مبدأ، دریافت در مقصد و پیگیری کالای در مسیر">
        <BranchPicker />
        {manage && (
          <button className="op-btn primary" onClick={() => { write.reset(); setCreating(true); setTo(branch?.id ?? ''); setFrom(''); }}>
            <Plus size={17} /> انتقال جدید
          </button>
        )}
      </PageHeader>
      <Tabs />
      <div className="inv-tools">
        <select aria-label="وضعیت انتقال" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
          <option value="">همه وضعیت‌ها</option>
          {Object.entries(transferStatusLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {!list.isSuccess ? <Load query={list} /> : !list.data.data.length ? (
        <EmptyState title="انتقالی با این فیلتر وجود ندارد"><span>برای جابه‌جایی موجودی بین شعبه‌ها انتقال ثبت کنید.</span></EmptyState>
      ) : (
        <section className="surface inv-table-wrap">
          <table className="ops-table">
            <thead><tr><th>شماره</th><th>مبدأ</th><th>مقصد</th><th>وضعیت</th><th>ردیف‌ها</th><th>تاریخ</th></tr></thead>
            <tbody>
              {list.data.data.map((t) => (
                <tr key={t.id}>
                  <td><Link href={'/inventory/transfers/' + t.id} dir="ltr"><strong>{t.number}</strong></Link></td>
                  <td>{t.fromBranch.name}</td><td>{t.toBranch.name}</td>
                  <td><span className={`inv-badge ${t.status}`}>{transferStatusLabels[t.status] ?? t.status}</span></td>
                  <td>{toFa(t._count?.lines ?? 0)}</td><td>{formatDateFa(t.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <Pager meta={list.data?.meta ?? { page: 1, totalPages: 1, total: 0 }} onPage={setPage} />
      {creating && manage && (
        <Dialog title="انتقال جدید" close={() => setCreating(false)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!source || !toBranchId) { alert('شعبه مبدأ و مقصد را انتخاب کنید.'); return; }
              if (source === toBranchId) { alert('شعبه مبدأ و مقصد نباید یکی باشند.'); return; }
              if (lines.some((l) => !l.ingredientId || !/^\d{1,12}(\.\d{1,4})?$/.test(l.quantity))) { alert('هر ردیف باید ماده و مقدار معتبر داشته باشد.'); return; }
              if (!confirm('پس از تأیید مدیر، خروج از مبدأ موجودی آن شعبه را کاهش می‌دهد و کالا در «در مسیر» مقصد ثبت می‌شود. ادامه می‌دهید؟')) return;
              write.mutate(
                {
                  path: 'inventory/transfers',
                  body: { requestId: requestId(), fromBranchId: source, toBranchId, notes: field(new FormData(e.currentTarget), 'notes'), lines: lines.map((l) => ({ ingredientId: l.ingredientId, quantity: l.quantity, unit: l.unit, note: '' })) },
                },
                { onSuccess: () => { setCreating(false); setLines([{ ingredientId: '', quantity: '', unit: 'G' }]); } },
              );
            }}
          >
            <label>
              از شعبه
              <select required value={source} onChange={(e) => setFrom(e.target.value)}>
                {active.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label>
              به شعبه
              <select required value={toBranchId} onChange={(e) => setTo(e.target.value)}>
                <option value="">انتخاب کنید</option>
                {active.filter((b) => b.id !== source).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label className="full">یادداشت<textarea name="notes" maxLength={1000} /></label>
            <div className="inv-lines full">
              {lines.map((line, index) => {
                const ing = ingredients.data?.data.find((i) => i.id === line.ingredientId);
                const bal = sourceStock.data?.data.find((r) => r.ingredientId === line.ingredientId);
                return (
                  <div className="inv-line" key={index}>
                    <label>
                      ماده اولیه
                      <select aria-label={`ماده ردیف ${index + 1}`} value={line.ingredientId} onChange={(e) => {
                        const picked = ingredients.data?.data.find((i) => i.id === e.target.value);
                        setLines(lines.map((l, i) => (i === index ? { ...l, ingredientId: e.target.value, unit: picked?.baseUnit ?? 'G' } : l)));
                      }}>
                        <option value="">انتخاب کنید</option>
                        {(ingredients.data?.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.name} ({i.code})</option>)}
                      </select>
                    </label>
                    <label>مقدار<input aria-label={`مقدار ردیف ${index + 1}`} dir="ltr" inputMode="decimal" value={line.quantity} onChange={(e) => setLines(lines.map((l, i) => (i === index ? { ...l, quantity: e.target.value } : l)))} /></label>
                    <label>
                      واحد
                      <select aria-label={`واحد ردیف ${index + 1}`} value={line.unit} onChange={(e) => setLines(lines.map((l, i) => (i === index ? { ...l, unit: e.target.value } : l)))}>
                        {ing ? (ing.baseUnit === 'G' || ing.baseUnit === 'KG' ? ['G', 'KG'] : ing.baseUnit === 'ML' || ing.baseUnit === 'L' ? ['ML', 'L'] : [ing.baseUnit]).map((u) => <option key={u} value={u}>{inventoryUnits[u as keyof typeof inventoryUnits]}</option>) : <option value="G">گرم</option>}
                      </select>
                    </label>
                    <small>{bal ? `موجودی مبدأ: ${toFa(bal.quantity)} ${inventoryUnits[bal.unit]}` : ing ? 'موجودی مبدأ: بدون رکورد' : ''}</small>
                    <button type="button" className="op-btn" disabled={lines.length <= 1} onClick={() => setLines(lines.filter((_, i) => i !== index))}>حذف</button>
                  </div>
                );
              })}
              <button type="button" className="op-btn" onClick={() => setLines([...lines, { ingredientId: '', quantity: '', unit: 'G' }])}>افزودن ردیف</button>
            </div>
            <WriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary" disabled={write.isPending}>{write.isPending ? 'در حال ثبت…' : 'ثبت انتقال'}</button>
              <button type="button" className="op-btn" onClick={() => setCreating(false)}>انصراف</button>
            </div>
            {!ingredients.isSuccess && <Load query={ingredients} />}
          </form>
        </Dialog>
      )}
    </>
  );
}
