'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { inventoryUnits, type RecipeView } from '@cafe/contracts';
import { PageHeader } from '@/components/orders/OrderViews';
import { Tabs, Load } from '@/components/inventory/UI';
import { useInventory } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney, multiplyDecimal } from '@/lib/money';

export default function RecipeDetails() {
  const { id } = useParams<{ id: string }>();
  const recipe = useInventory<RecipeView>('inventory/recipes/' + id);
  const r = recipe.data;
  return (
    <>
      <PageHeader title={r ? `${r.product.name}${r.variant ? ' · ' + r.variant.name : ''}` : 'دستور پخت'} subtitle={r ? `نسخه ${toFa(r.version)} · ${r.active ? 'فعال' : 'غیرفعال'}` : undefined} />
      <Tabs />
      <p><Link href="/inventory/recipes" className="back-link"><ArrowRight size={15} /> بازگشت به دستورهای پخت</Link></p>
      {!recipe.isSuccess || !r ? <Load query={recipe} /> : (
        <>
          <section className="surface inv-kv">
            <div><small>نسخه</small><dd>{toFa(r.version)}</dd></div>
            <div><small>وضعیت</small><dd>{r.active ? 'فعال' : 'غیرفعال (نسخه تاریخی)'}</dd></div>
            <div><small>بهای تمام‌شده تخمینی</small><dd>{Number(r.cost) > 0 ? formatMoney(r.cost, r.product.currency) : 'نامشخص'}</dd></div>
            <div><small>قیمت فروش مبنا</small><dd>{Number(r.price) > 0 ? formatMoney(r.price, r.product.currency) : 'ثبت نشده'}</dd></div>
            <div><small>حاشیه (سهم بهای مواد از قیمت)</small><dd>{r.estimatedMargin ? `${toFa(r.estimatedMargin)}٪` : 'قابل محاسبه نیست'}</dd></div>
            <div><small>تاریخ ثبت نسخه</small><dd>{formatDateFa(r.createdAt)}</dd></div>
            <div><small>یادداشت آماده‌سازی</small><dd>{r.notes || '—'}</dd></div>
            <div><small>کامل بودن برآورد</small><dd>{r.estimateIncomplete ? 'برآورد ناقص است؛ برای برخی مواد بهای خرید ثبت نشده.' : 'کامل'}</dd></div>
          </section>
          <h2>مواد اولیه</h2>
          <section className="surface inv-table-wrap">
            <table className="ops-table">
              <thead><tr><th>ماده</th><th>مقدار دستور</th><th>واحد ثبت</th><th>معادل واحد پایه</th><th>بهای واحد</th><th>هزینه ردیف</th></tr></thead>
              <tbody>
                {r.lines.map((l) => (
                  <tr key={l.id}>
                    <td><strong>{l.ingredient.name}</strong><small className="block">{l.ingredient.code}</small></td>
                    <td dir="ltr">{toFa(l.enteredQuantity)} {inventoryUnits[l.enteredUnit]}</td>
                    <td>{inventoryUnits[l.enteredUnit]}</td>
                    <td dir="ltr">{toFa(l.quantity)} {inventoryUnits[l.ingredient.baseUnit]}</td>
                    <td>{Number(l.unitCost) > 0 ? formatMoney(l.unitCost, r.product.currency) : 'نامشخص'}</td>
                    <td>{formatMoney(multiplyDecimal(l.quantity, l.unitCost), r.product.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <p><small>برآوردها بر پایه میانگین بهای ثبت‌شده انبار در زمان ساخت نسخه است؛ گزارش سود و زیان محسوب نمی‌شود. نسخه‌های پیشین با ساخت نسخه جدید غیرفعال می‌شوند و تغییر نمی‌کنند.</small></p>
        </>
      )}
    </>
  );
}
