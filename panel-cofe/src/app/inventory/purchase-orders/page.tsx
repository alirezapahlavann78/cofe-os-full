'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { inventoryUnits, poStatusLabels, type Branch, type Ingredient, type Paged, type PurchaseOrder, type Supplier } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, Dialog, WriteError, Pager, BranchPicker, field } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite, useBranch, query, requestId } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';

interface Row { ingredientId: string; quantity: string; unit: string; expectedUnitCost: string }
export default function PurchaseOrdersPage() {
  const { manage, identity } = useCafeRole();
  const { branch } = useBranch(identity);
  const [filter, setFilter] = useState(''), [page, setPage] = useState(1), [creating, setCreating] = useState(false);
  const [lines, setLines] = useState<Row[]>([{ ingredientId: '', quantity: '', unit: 'G', expectedUnitCost: '' }]);
  const [supplierId, setSupplier] = useState(''), [branchId, setBranch] = useState('');
  const list = useInventory<Paged<PurchaseOrder>>('inventory/purchase-orders' + query({ branchId: branch?.id, filter, page, limit: 20 }));
  const suppliers = useInventory<Supplier[]>('inventory/suppliers?filter=active');
  const ingredients = useInventory<Paged<Ingredient>>('inventory/ingredients?filter=active&limit=100');
  const allBranches = useInventory<Branch[]>('inventory/branches/all');
  const write = useInventoryWrite();
  const targetBranch = branchId || branch?.id || '';
  const chosenBranch = (allBranches.data ?? []).find((b) => b.id === targetBranch) ?? branch;
  return (
    <>
      <PageHeader title="سفارش‌های خرید" subtitle="چرخه پیش‌نویس، تأیید، سفارش و دریافت کالا با ثبت بچ و سند انبار">
        <BranchPicker />
        {manage && (
          <button className="op-btn primary" onClick={() => { write.reset(); setCreating(true); }}>
            <Plus size={17} /> سفارش خرید جدید
          </button>
        )}
      </PageHeader>
      <Tabs />
      <div className="inv-tools">
        <select aria-label="وضعیت سفارش" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
          <option value="">همه وضعیت‌ها</option>
          {Object.entries(poStatusLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {!list.isSuccess ? <Load query={list} /> : !list.data.data.length ? (
        <EmptyState title="سفارش خریدی با این فیلتر وجود ندارد">
          {manage && <button className="op-btn primary" onClick={() => { write.reset(); setCreating(true); }}>ساخت اولین سفارش خرید</button>}
        </EmptyState>
      ) : (
        <section className="surface inv-table-wrap">
          <table className="ops-table">
            <thead><tr><th>شماره</th><th>تأمین‌کننده</th><th>شعبه</th><th>وضعیت</th><th>ردیف‌ها</th><th>تاریخ</th></tr></thead>
            <tbody>
              {list.data.data.map((p) => (
                <tr key={p.id}>
                  <td><Link href={'/inventory/purchase-orders/' + p.id} dir="ltr"><strong>{p.number}</strong></Link></td>
                  <td>{p.supplier.name}</td><td>{p.branch.name}</td>
                  <td><span className={`inv-badge ${p.status}`}>{poStatusLabels[p.status] ?? p.status}</span></td>
                  <td>{toFa(p._count?.lines ?? 0)}</td><td>{formatDateFa(p.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <Pager meta={list.data?.meta ?? { page: 1, totalPages: 1, total: 0 }} onPage={setPage} />
      {creating && manage && (
        <Dialog title="سفارش خرید جدید" close={() => setCreating(false)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!supplierId || !targetBranch) { alert('تأمین‌کننده و شعبه مقصد را انتخاب کنید.'); return; }
              if (lines.some((l) => !l.ingredientId || !/^\d{1,12}(\.\d{1,4})?$/.test(l.quantity) || !/^\d{1,9}(\.\d{1,4})?$/.test(l.expectedUnitCost))) {
                alert('هر ردیف باید ماده، مقدار و بهای واحد معتبر داشته باشد.'); return;
              }
              const f = new FormData(e.currentTarget);
              const expectedDate = field(f, 'expectedDate');
              write.mutate(
                {
                  path: 'inventory/purchase-orders',
                  body: {
                    requestId: requestId(), branchId: targetBranch, supplierId, currency: chosenBranch?.currency ?? 'IRT',
                    ...(expectedDate && { expectedDate }), notes: field(f, 'notes'),
                    lines: lines.map((l) => ({ ingredientId: l.ingredientId, quantity: l.quantity, unit: l.unit, expectedUnitCost: l.expectedUnitCost, note: '' })),
                  },
                },
                { onSuccess: () => { setCreating(false); setLines([{ ingredientId: '', quantity: '', unit: 'G', expectedUnitCost: '' }]); } },
              );
            }}
          >
            <label>
              تأمین‌کننده
              <select required value={supplierId} onChange={(e) => setSupplier(e.target.value)}>
                <option value="">انتخاب کنید</option>
                {(suppliers.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label>
              شعبه مقصد
              <select required value={targetBranch} onChange={(e) => setBranch(e.target.value)}>
                {(allBranches.data ?? []).filter((b) => b.isActive).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label>تاریخ تحویل مورد انتظار (اختیاری)<input name="expectedDate" type="date" /></label>
            <label className="full">یادداشت<textarea name="notes" maxLength={1000} /></label>
            <div className="inv-lines full">
              {lines.map((line, index) => {
                const ing = ingredients.data?.data.find((i) => i.id === line.ingredientId);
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
                    <label>بهای واحد مورد انتظار<input aria-label={`بهای واحد ردیف ${index + 1}`} dir="ltr" inputMode="decimal" placeholder={chosenBranch?.currency ?? 'IRT'} value={line.expectedUnitCost} onChange={(e) => setLines(lines.map((l, i) => (i === index ? { ...l, expectedUnitCost: e.target.value } : l)))} /></label>
                    <button type="button" className="op-btn" disabled={lines.length <= 1} onClick={() => setLines(lines.filter((_, i) => i !== index))}>حذف</button>
                  </div>
                );
              })}
              <button type="button" className="op-btn" onClick={() => setLines([...lines, { ingredientId: '', quantity: '', unit: 'G', expectedUnitCost: '' }])}>افزودن ردیف</button>
            </div>
            <WriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary" disabled={write.isPending}>{write.isPending ? 'در حال ذخیره…' : 'ثبت پیش‌نویس'}</button>
              <button type="button" className="op-btn" onClick={() => setCreating(false)}>انصراف</button>
            </div>
            {!ingredients.isSuccess && <Load query={ingredients} />}
            {suppliers.isSuccess && !suppliers.data.length && <p className="full c-error" role="status">ابتدا یک تأمین‌کننده فعال ثبت کنید.</p>}
          </form>
        </Dialog>
      )}
    </>
  );
}
