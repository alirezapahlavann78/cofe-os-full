'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ShoppingBasket, Trash2, CheckCircle2 } from 'lucide-react';
import {
  channels,
  type Channel,
  type Checkout,
  type Category,
  type CafeTable,
  type PaymentMethod,
  type OrderResponseDto,
} from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { Photo, Load, Dialog } from '@/components/catalog/UI';
import { Configure, Quantity } from '@/components/catalog/Configure';
import { EmptyState, PageHeader, OrderPagination, shortId } from '@/components/orders/OrderViews';
import { useRead, useWrite, type Products } from '@/lib/api/catalog';
import { ApiError } from '@/lib/api/client';
import { total, type Line } from '@/lib/cart';
import { formatMoney } from '@/lib/money';
import { toFa } from '@/lib/i18n';
import { PAYMENT_METHOD_LABELS } from '@/types/frontend';

function Grid({ choose }: { choose: (id: string) => void }) {
  const [q, search] = useState(''),
    [category, select] = useState(''),
    [page, go] = useState(1);
  const categories = useRead<Category[]>('menu/categories?filter=visible');
  const query = useRead<Products>(
    'menu/products?' +
      new URLSearchParams({
        filter: 'sale',
        search: q,
        page: String(page),
        ...(category && { categoryId: category }),
      }),
    true,
    20000,
  );
  return (
    <section className="stack">
      <input
        aria-label="جستجو"
        placeholder="جستجوی محصول یا کد…"
        value={q}
        maxLength={100}
        onChange={(e) => {
          search(e.target.value);
          go(1);
        }}
      />
      {!categories.isSuccess ? (
        <Load query={categories} />
      ) : (
        <nav className="menu-tabs">
          {[{ name: 'همه', id: '' }, ...categories.data].map((c) => (
            <button
              key={c.id}
              aria-pressed={category === c.id}
              onClick={() => {
                select(c.id);
                go(1);
              }}
            >
              {c.name}
            </button>
          ))}
        </nav>
      )}
      {!query.isSuccess ? (
        <Load query={query} />
      ) : (
        <>
          {!query.data.data.length && <EmptyState title="محصول قابل فروشی یافت نشد" />}
          <div className="tiles grid-pos">
            {query.data.data.map((p) => {
              const variant = p.variants.find((v) => v.isAvailable);
              const unavailable = p.variants.length > 0 && !variant;
              return (
                <button className="surface" key={p.id} disabled={unavailable} onClick={() => choose(p.id)}>
                  <Photo src={p.imageUrl} />
                  <strong>
                    {p.name} {p.featured ? '★' : ''}
                  </strong>
                  <small>
                    {unavailable
                      ? 'ناموجود'
                      : (variant ? variant.name + ' · ' : '') +
                        formatMoney(variant?.price ?? p.basePrice, p.currency!)}
                  </small>
                </button>
              );
            })}
          </div>
          <OrderPagination meta={query.data.meta} onPage={go} />
        </>
      )}
    </section>
  );
}

export default function POS() {
  const { identity } = useCafeRole();
  const key = 'checkout:' + identity;
  const [pending, setPending] = useState<Checkout | undefined>(() => {
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? JSON.parse(raw) : undefined;
    } catch {
      return undefined;
    }
  });
  const [lines, change] = useState<Line[]>([]),
    [edit, open] = useState<{ id: string; index?: number }>(),
    [error, setError] = useState(''),
    [receipt, done] = useState<OrderResponseDto>(),
    [review, show] = useState(false),
    [checked, confirmLink] = useState(false);
  const [tableId, table] = useState(() => new URLSearchParams(location.search).get('table') ?? '');
  const [channel, setChannel] = useState<Channel>(tableId ? 'DINE_IN' : 'COUNTER'),
    [paymentMethod, pay] = useState<PaymentMethod>('CASH'),
    [customerNote, note] = useState('');
  const tables = useRead<CafeTable[]>('tables', channel === 'DINE_IN', 10000);
  const free = tables.data?.filter((t) => t.isActive && !t.orders.length) ?? [];
  useEffect(() => {
    if (tables.isSuccess && !checked && channel === 'DINE_IN') {
      if (!free.some((t) => t.id === tableId)) {
        table('');
        setChannel('COUNTER');
      }
      confirmLink(true);
    }
  }, [tables.isSuccess, checked, channel, tableId, free]);
  const write = useWrite<OrderResponseDto>();
  const lock = useRef(false);
  const currency = lines[0]?.currency;
  const sum = currency ? formatMoney(total(lines), currency) : '—';
  function clear() {
    sessionStorage.removeItem(key);
    setPending(undefined);
  }
  function submit() {
    if (lock.current) return;
    lock.current = true;
    setError('');
    show(false);
    const payload: Checkout = pending ?? {
      requestId: crypto.randomUUID(),
      customerNote,
      paymentMethod,
      currency,
      channel,
      ...(channel === 'DINE_IN' && { tableId }),
      items: lines.map(({ productId, quantity, note, optionIds, variantId, expectedPrice }) => ({
        productId,
        quantity,
        note,
        optionIds,
        variantId,
        expectedPrice,
      })),
    };
    try {
      sessionStorage.setItem(key, JSON.stringify(payload));
    } catch {
      lock.current = false;
      setError('ذخیره امن درخواست در این زبانه ممکن نیست. سفارش ارسال نشد.');
      return;
    }
    setPending(payload);
    write.mutate(
      { path: 'orders/pos', body: payload },
      {
        onSuccess: (o) => {
          clear();
          change([]);
          note('');
          table('');
          done(o);
        },
        onError: (e) => {
          if (e instanceof ApiError && [400, 403, 409].includes(e.status)) {
            clear();
            setError(
              e.status === 409
                ? 'قیمت تغییر کرده یا میز اشغال شده است. اقلام و میز را دوباره بررسی کنید.'
                : 'محصول، گزینه‌ها، دسترسی یا واحد پول معتبر نیست. سبد را اصلاح کنید.',
            );
            void tables.refetch();
          } else setError('پاسخ قطعی دریافت نشد. همان درخواست را دوباره بررسی کنید.');
        },
        onSettled: () => {
          lock.current = false;
        },
      },
    );
  }
  return (
    <>
      <PageHeader title="صندوق فروش" subtitle="ثبت سفارش بدون تأیید پرداخت" />
      {receipt && (
        <div role="status" className="surface padded c-row">
          <CheckCircle2 />
          سفارش ثبت شد{' '}
          <Link href={'/orders/' + receipt.id}>
            مشاهده سفارش <bdi>#{shortId(receipt)}</bdi>
          </Link>
        </div>
      )}
      {pending ? (
        <section className="surface padded stack">
          <h2>{write.isPending ? 'در حال ثبت…' : 'درخواست تعیین‌تکلیف نشده'}</h2>
          {!write.isPending && (
            <>
              <p>{error || 'پیش از سفارش جدید، نتیجه درخواست قبلی را بررسی کنید.'}</p>
              <p>
                {channels[pending.channel]} · {formatMoney(total(pending.items), pending.currency)}
              </p>
              <button className="op-btn primary" onClick={submit}>
                بررسی و ارسال مجدد همان درخواست
              </button>
            </>
          )}
        </section>
      ) : (
        <div className="catalog pos">
          <Grid
            choose={(id) => {
              done(undefined);
              if (lines.length >= 100) return setError('حداکثر ۱۰۰ ردیف در هر سفارش مجاز است.');
              open({ id });
            }}
          />
          {!!lines.length && (
            <a href="#basket" className="mobile-cart op-btn primary">
              <ShoppingBasket size={18} />
              مشاهده سبد · {sum}
            </a>
          )}
          <aside id="basket" className="surface padded stack">
            <div className="c-row spread">
              <h2>سبد سفارش</h2>
              <ShoppingBasket />
            </div>
            <div className="c-row channels">
              {(Object.keys(channels) as Channel[]).map((k) => (
                <button key={k} aria-pressed={channel === k} onClick={() => setChannel(k)}>
                  {channels[k]}
                </button>
              ))}
            </div>
            {channel === 'DINE_IN' &&
              (!tables.isSuccess ? (
                <Load query={tables} />
              ) : (
                <label>
                  میز آزاد
                  <select value={tableId} onChange={(e) => table(e.target.value)}>
                    <option value="">انتخاب میز</option>
                    {free.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            {!lines.length && <p className="cart-empty">برای شروع یک محصول انتخاب کنید.</p>}
            {lines.map((l, i) => (
              <article className="stack" key={i}>
                <div className="c-row spread">
                  <button className="text-right" onClick={() => open({ id: l.productId, index: i })}>
                    <strong>{l.name}</strong>
                    <small>{l.description} · ویرایش</small>
                    {l.note}
                  </button>
                  <button aria-label="حذف قلم" onClick={() => change(lines.filter((_, n) => i !== n))}>
                    <Trash2 size={17} />
                  </button>
                </div>
                <div className="c-row spread">
                  <Quantity
                    value={l.quantity}
                    change={(n) => change(lines.map((x, j) => (i === j ? { ...x, quantity: n } : x)))}
                  />
                  {formatMoney(total([l]), l.currency)}
                </div>
              </article>
            ))}
            <label>
              یادداشت سفارش
              <input value={customerNote} maxLength={1000} onChange={(e) => note(e.target.value)} />
            </label>
            <label>
              روش پرداخت پیشنهادی
              <select value={paymentMethod} onChange={(e) => pay(e.target.value as PaymentMethod)}>
                {(['CASH', 'ONLINE', 'OTHER'] as const).map((k) => (
                  <option key={k} value={k}>
                    {PAYMENT_METHOD_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
            <div className="c-row spread">
              جمع اقلام<span>{sum}</span>
            </div>
            <div className="c-row spread">
              <strong>مبلغ نهایی</strong>
              <strong>{sum}</strong>
            </div>
            {error && (
              <p role="alert" className="c-error">
                {error}
              </p>
            )}
            <button
              className="op-btn primary"
              disabled={
                !lines.length ||
                write.isPending ||
                (channel === 'DINE_IN' && (!tables.isSuccess || !checked || !free.some((t) => t.id === tableId)))
              }
              onClick={() => show(true)}
            >
              ثبت سفارش
            </button>
          </aside>
        </div>
      )}
      {edit && (
        <Configure
          id={edit.id}
          initial={edit.index === undefined ? undefined : lines[edit.index]}
          close={() => open(undefined)}
          save={(line) => {
            open(undefined);
            if (lines.some((l, i) => l.currency !== line.currency && i !== edit.index))
              return setError('واحد پول همه اقلام باید یکسان باشد.');
            setError('');
            change(
              edit.index === undefined
                ? [...lines, line]
                : lines.map((l, i) => (edit.index === i ? line : l)),
            );
          }}
        />
      )}
      {review && (
        <Dialog title="تأیید سفارش" close={() => show(false)}>
          <div className="stack">
            <strong>
              {channels[channel]} {channel === 'DINE_IN' && free.find((t) => t.id === tableId)?.name}
            </strong>
            {lines.map((l, i) => (
              <p key={i}>
                {toFa(l.quantity)} × {l.name} · {l.description}
              </p>
            ))}
            <h2>{sum}</h2>
            <p>این اقدام به معنی دریافت وجه نیست.</p>
            <button className="op-btn primary" disabled={write.isPending} onClick={submit}>
              تأیید و ثبت
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
