import type { PublicMenu } from '@cafe/contracts';
import { Photo } from './UI';
import { formatMoney } from '@/lib/money';
import { toFa } from '@/lib/i18n';
import { EmptyState } from '@/components/orders/OrderViews';
export function Preview({ menu }: { menu: PublicMenu }) {
  return (
    <div className="stack preview">
      <header>
        <small>منوی کافه</small>
        <h1>{menu.cafe}</h1>
      </header>
      {!menu.categories.some((c) => c.products.length) && <EmptyState title="محصولی برای نمایش وجود ندارد" />}
      {menu.categories
        .filter((c) => c.products.length)
        .map((c) => (
          <section key={c.name} className="stack">
            <div className="c-row">
              {c.imageUrl && <Photo src={c.imageUrl} />}
              <div>
                <h2>
                  {c.name} <small>{c.english}</small>
                </h2>
                <p>{c.description}</p>
              </div>
            </div>
            <div className={'tiles ' + (c.compact ? 'compact' : '')}>
              {c.products.map((p, i) => (
                <article className="surface stack padded" key={i}>
                  {!c.compact && <Photo src={p.imageUrl} />}
                  <div className="c-row spread">
                    <strong>
                      {p.name} {p.featured ? '★' : ''}
                    </strong>
                    {!p.variants.length && <bdi>{formatMoney(p.basePrice, p.currency)}</bdi>}
                  </div>
                  {p.description && <p>{p.description}</p>}
                  {p.variants.map((v) => (
                    <div className="c-row spread" key={v.name}>
                      {v.name}
                      <bdi>{formatMoney(v.price, p.currency)}</bdi>
                    </div>
                  ))}
                  {p.groups.map((g) => (
                    <details key={g.name}>
                      <summary>
                        {g.name} · {toFa(g.min)} تا {toFa(g.max)} انتخاب
                      </summary>
                      {g.options.map((o) => (
                        <div className="c-row spread" key={o.name}>
                          {o.name}
                          <bdi>+ {formatMoney(o.price, p.currency)}</bdi>
                        </div>
                      ))}
                    </details>
                  ))}
                  {!!p.gallery.length && (
                    <div className="c-row">
                      {p.gallery.map((src, j) => (
                        <Photo key={j} src={src} />
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}
