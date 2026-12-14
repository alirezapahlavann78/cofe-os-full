'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { inventoryUnits, type Ingredient, type Paged, type RecipeListResponse } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, Dialog, WriteError, Pager, Alert, field } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite, query } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';

interface Row { ingredientId: string; quantity: string; unit: string }
export function LineEditor({ lines, setLines, ingredients }: { lines: Row[]; setLines: (rows: Row[]) => void; ingredients: Ingredient[] }) {
  return (
    <div className="inv-lines full">
      {lines.map((line, index) => {
        const ing = ingredients.find((i) => i.id === line.ingredientId);
        return (
          <div className="inv-line" key={index}>
            <label>
              ماده اولیه
              <select aria-label={`ماده ردیف ${index + 1}`} value={line.ingredientId} onChange={(e) => setLines(lines.map((l, i) => (i === index ? { ...l, ingredientId: e.target.value } : l)))}>
                <option value="">انتخاب کنید</option>
                {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.code})</option>)}
              </select>
            </label>
            <label>
              مقدار
              <input aria-label={`مقدار ردیف ${index + 1}`} dir="ltr" inputMode="decimal" placeholder="مثلاً 18" value={line.quantity} onChange={(e) => setLines(lines.map((l, i) => (i === index ? { ...l, quantity: e.target.value } : l)))} />
            </label>
            <label>
              واحد
              <select aria-label={`واحد ردیف ${index + 1}`} value={line.unit} onChange={(e) => setLines(lines.map((l, i) => (i === index ? { ...l, unit: e.target.value } : l)))}>
                {ing ? (ing.baseUnit === 'G' || ing.baseUnit === 'KG' ? ['G', 'KG'] : ing.baseUnit === 'ML' || ing.baseUnit === 'L' ? ['ML', 'L'] : [ing.baseUnit]).map((u) => <option key={u} value={u}>{inventoryUnits[u as keyof typeof inventoryUnits]}</option>) : (Object.keys(inventoryUnits) as (keyof typeof inventoryUnits)[]).map((u) => <option key={u} value={u}>{inventoryUnits[u]}</option>)}
              </select>
            </label>
            <button type="button" className="op-btn" aria-label={`حذف ردیف ${index + 1}`} disabled={lines.length <= 1} onClick={() => setLines(lines.filter((_, i) => i !== index))}>حذف</button>
          </div>
        );
      })}
      <button type="button" className="op-btn" onClick={() => setLines([...lines, { ingredientId: '', quantity: '', unit: 'G' }])}>افزودن ردیف</button>
    </div>
  );
}
export default function RecipesPage() {
  const { manage } = useCafeRole();
  const [search, setSearch] = useState(''), [filter, setFilter] = useState('active'), [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [productId, setProduct] = useState('');
  const [lines, setLines] = useState<Row[]>([{ ingredientId: '', quantity: '', unit: 'G' }]);
  const list = useInventory<RecipeListResponse>('inventory/recipes' + query({ search, filter, page, limit: 25 }));
  const ingredients = useInventory<Paged<Ingredient>>('inventory/ingredients?filter=active&limit=100');
  const write = useInventoryWrite();
  const chosen = list.data?.products.find((p) => p.id === productId);
  return (
    <>
      <PageHeader title="دستور پخت و بهای تمام‌شده" subtitle="نسخه‌بندی دستور پخت هر محصول یا تنوع و برآورد حاشیه سود">
        {manage && (
          <button className="op-btn primary" onClick={() => { write.reset(); setCreating(true); }}>
            <Plus size={17} /> دستور پخت جدید
          </button>
        )}
      </PageHeader>
      <Tabs />
      {!manage && (
        <Alert>مدیریت دستور پخت فقط برای مالک یا مدیر کافه در دسترس است.</Alert>
      )}
      <div className="inv-tools">
        <input aria-label="جستجوی محصول" placeholder="نام محصول" value={search} maxLength={100} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <select aria-label="وضعیت" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}>
          <option value="active">نسخه‌های فعال</option>
          <option value="archived">نسخه‌های غیرفعال</option>
          <option value="all">همه نسخه‌ها</option>
        </select>
      </div>
      {list.isSuccess && list.data.missing.length > 0 && (
        <p className="surface padded">
          <strong>محصولات بدون دستور پخت فعال:</strong> {list.data.missing.join('، ')} — تا زمان تعریف دستور، مصرف انبار برای این محصولات ثبت نمی‌شود و POS هشدار می‌دهد.
        </p>
      )}
      {!list.isSuccess ? <Load query={list} /> : !list.data.data.length ? (
        <EmptyState title="دستور پختی ثبت نشده است">
          {manage && <button className="op-btn primary" onClick={() => { write.reset(); setCreating(true); }}>تعریف اولین دستور پخت</button>}
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {list.data.data.map((r) => (
            <div key={r.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={'/inventory/recipes/' + r.id}><strong>{r.product.name}{r.variant ? ' · ' + r.variant.name : ''}</strong></Link>
                <small className="block">نسخه {toFa(r.version)} · {toFa(r.lines.length)} ماده · {r.active ? 'فعال' : 'غیرفعال'} · {formatDateFa(r.createdAt)}</small>
              </span>
              <span className="pill">{Number(r.cost) > 0 ? formatMoney(r.cost, r.product.currency) : 'بهای نامشخص'}</span>
              <span className="pill">{r.estimatedMargin ? `حاشیه ${toFa(r.estimatedMargin)}٪ از قیمت` : 'قیمت ثبت نشده'}</span>
              {r.estimateIncomplete && <span className="pill">برآورد ناقص</span>}
            </div>
          ))}
        </section>
      )}
      <Pager meta={list.data?.meta ?? { page: 1, totalPages: 1, total: 0 }} onPage={setPage} />
      {creating && manage && (
        <Dialog title="دستور پخت جدید" close={() => setCreating(false)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (lines.some((l) => !l.ingredientId || !/^\d{1,12}(\.\d{1,4})?$/.test(l.quantity))) {
                write.reset();
                alert('همه ردیف‌ها باید ماده اولیه و مقدار عددی معتبر داشته باشند.');
                return;
              }
              const form = new FormData(e.currentTarget);
              const variantId = field(form, 'variantId');
              const notes = field(form, 'notes');
              write.mutate(
                { path: 'inventory/recipes', body: { productId, ...(variantId && { variantId }), notes, active: true, lines: lines.map((l) => ({ ingredientId: l.ingredientId, quantity: l.quantity, unit: l.unit, note: '' })) } },
                { onSuccess: () => { setCreating(false); setLines([{ ingredientId: '', quantity: '', unit: 'G' }]); } },
              );
            }}
          >
            <label>
              محصول
              <select required value={productId} onChange={(e) => setProduct(e.target.value)}>
                <option value="">انتخاب کنید</option>
                {(list.data?.products ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            {chosen?.variants.length ? (
              <label>
                تنوع (اختیاری)
                <select name="variantId" defaultValue="">
                  <option value="">دستور پایه محصول</option>
                  {chosen.variants.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
              </label>
            ) : <span />}
            {!ingredients.isSuccess ? <Load query={ingredients} /> : <LineEditor lines={lines} setLines={setLines} ingredients={ingredients.data.data} />}
            <label className="full">یادداشت آماده‌سازی<textarea name="notes" maxLength={500} /></label>
            <WriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary" disabled={write.isPending || !productId}>{write.isPending ? 'در حال ذخیره…' : 'ثبت نسخه جدید'}</button>
              <button type="button" className="op-btn" onClick={() => setCreating(false)}>انصراف</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
