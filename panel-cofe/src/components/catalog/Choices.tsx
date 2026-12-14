import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ChoiceInput } from '@cafe/contracts';
import { Field, text } from './UI';
type Initial = ChoiceInput & { sku?: string | null };
export function choices(f: FormData) {
  return f.getAll('key').map((k) => ({
    name: text(f, 'n' + k),
    price: text(f, 'p' + k),
    isAvailable: f.has('a' + k),
    sortOrder: Number(f.get('s' + k)),
    ...(f.has('sku' + k) && { sku: text(f, 'sku' + k) }),
  }));
}
export function Choices({ initial = [], variant = false }: { initial?: Initial[]; variant?: boolean }) {
  const [rows, setRows] = useState(() => initial.map((v, i) => ({ key: String(i), v })));
  const title = variant ? 'تنوع' : 'گزینه';
  return (
    <section className="stack">
      <p>{variant ? 'تنوع‌ها · قیمت مستقل به جای قیمت پایه' : 'گزینه‌ها · مبلغ افزوده به قیمت محصول'}</p>
      {rows.map(({ v, key }) => (
        <div className="choice" key={key}>
          <input type="hidden" name="key" value={key} />
          <Field label={'نام ' + title} required name={'n' + key} value={v.name} />
          <Field label={variant ? 'قیمت تنوع' : 'مبلغ اضافه'} name={'p' + key} value={v.price} type="price" />
          {variant && <Field label="کد تنوع" name={'sku' + key} max={50} value={v.sku} />}
          <Field label="ترتیب" name={'s' + key} value={v.sortOrder} type="number" />
          <Field label="موجود" name={'a' + key} value={v.isAvailable} type="checkbox" />
          <button
            className="op-btn danger"
            type="button"
            aria-label={'حذف ' + title}
            onClick={() => {
              if (confirm('حذف ' + title + ' از تنظیمات؟')) setRows((rs) => rs.filter((r) => r.key !== key));
            }}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="op-btn"
        disabled={rows.length >= 50}
        onClick={() =>
          setRows([
            ...rows,
            {
              key: crypto.randomUUID(),
              v: { name: '', price: '0', sortOrder: rows.length, isAvailable: true },
            },
          ])
        }
      >
        <Plus size={16} />
        افزودن {title}
      </button>
    </section>
  );
}
