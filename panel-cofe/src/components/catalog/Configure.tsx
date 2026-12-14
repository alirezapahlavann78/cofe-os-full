import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { configure, total, type Line } from '@/lib/cart';
import { useRead } from '@/lib/api/catalog';
import { Dialog, Load } from './UI';
import { formatMoney } from '@/lib/money';
import { toFa } from '@/lib/i18n';
import type { Product } from '@cafe/contracts';
export function Quantity({ value, change }: { value: number; change: (n: number) => void }) {
  return (
    <div className="counter">
      <button aria-label="افزایش" disabled={value >= 999} onClick={() => change(value + 1)}>
        <Plus size={16} />
      </button>
      {toFa(value)}
      <button disabled={value <= 1} aria-label="کاهش" onClick={() => change(value - 1)}>
        <Minus size={16} />
      </button>
    </div>
  );
}
export function Configure({
  id,
  initial,
  close,
  save,
}: {
  id: string;
  initial?: Line;
  close: () => void;
  save: (line: Line) => void;
}) {
  const product = useRead<Product>('menu/products/' + id);
  const [variant, pick] = useState(initial?.variantId ?? ''),
    [options, set] = useState(initial?.optionIds ?? []),
    [qty, adjust] = useState(initial?.quantity ?? 1),
    [note, change] = useState(initial?.note ?? '');
  const p = product.data;
  const line = p && configure(p, variant, options, qty, note);
  return (
    <Dialog title={p?.name ?? 'انتخاب محصول'} close={close}>
      {!product.isSuccess || !p ? (
        <Load query={product} />
      ) : (
        <div className="catalog stack">
          {!!p.variants.length && (
            <fieldset>
              <legend>انتخاب تنوع</legend>
              {p.variants.map((v) => (
                <label key={v.id} className="pick">
                  <input
                    type="radio"
                    name="variant"
                    checked={variant === v.id}
                    disabled={!v.isAvailable}
                    onChange={() => pick(v.id)}
                  />
                  {v.name}
                  <bdi>{v.isAvailable ? formatMoney(v.price, p.currency!) : 'ناموجود'}</bdi>
                </label>
              ))}
            </fieldset>
          )}
          {p.links.map(
            ({ group: g }) =>
              g.isAvailable && (
                <fieldset key={g.id}>
                  <legend>
                    {g.name} · {toFa(g.min)} تا {toFa(g.max)} انتخاب
                  </legend>
                  {g.options.map((o) => (
                    <label className="pick" key={o.id}>
                      <input
                        name={g.id}
                        type={g.max === 1 && g.min === 1 ? 'radio' : 'checkbox'}
                        disabled={!o.isAvailable}
                        checked={options.includes(o.id)}
                        onChange={() => {
                          const rest =
                            g.max === 1
                              ? options.filter((id) => !g.options.some((x) => x.id === id))
                              : options;
                          set(options.includes(o.id) ? options.filter((id) => id !== o.id) : [...rest, o.id]);
                        }}
                      />
                      {o.name}
                      <bdi>{o.isAvailable ? '+ ' + formatMoney(o.price, p.currency!) : 'ناموجود'}</bdi>
                    </label>
                  ))}
                </fieldset>
              ),
          )}
          <label>
            یادداشت قلم
            <input value={note} maxLength={500} onChange={(e) => change(e.target.value)} />
          </label>
          <div className="c-row spread">
            <Quantity value={qty} change={adjust} />
            <strong>
              {line ? formatMoney(total([line]), line.currency) : 'موجودی و تعداد انتخاب‌ها را بررسی کنید'}
            </strong>
          </div>
          <button className="op-btn primary" disabled={!line} onClick={() => line && save(line)}>
            {initial ? 'ذخیره تغییرات' : 'افزودن به سبد'}
          </button>
        </div>
      )}
    </Dialog>
  );
}
