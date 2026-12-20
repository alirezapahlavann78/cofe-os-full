'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import type { CustomerView, Paged } from '@cafe/contracts';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Pager, Dialog, field } from '@/components/inventory/UI';
import { CustomersTabs, CrmError, StatusPill, Points } from '@/components/crm/UI';
import { query, requestId, useCrm, useCrmWrite } from '@/lib/api/crm';
import { formatDateFa } from '@/lib/i18n';

/** Customer directory: search, advanced filters, tags and registration (staff+). */
export default function CustomersPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [tag, setTag] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const list = useCrm<Paged<CustomerView>>(
    'customers' + query({ search: search || undefined, status: status === 'all' ? undefined : status, tag: tag || undefined, page, limit: 25 }),
  );
  const write = useCrmWrite();

  return (
    <>
      <PageHeader title="مشتریان" subtitle="پویش مشتریان، پروفایل، سوابق سفارش و سگمنت‌ها — داده زنده از سرور">
        <button className="op-btn primary" onClick={() => { write.reset(); setCreating(true); }}>
          <Plus size={17} /> ثبت مشتری
        </button>
      </PageHeader>
      <CustomersTabs />
      <div className="inv-tools">
        <input
          aria-label="جستجو"
          placeholder="نام، تلفن یا ایمیل"
          value={search}
          maxLength={100}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
        />
        <select aria-label="وضعیت" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="all">همه وضعیت‌ها</option>
          <option value="ACTIVE">فعال</option>
          <option value="INACTIVE">غیرفعال</option>
        </select>
        <input
          aria-label="برچسب"
          placeholder="برچسب (مثلاً vip)"
          value={tag}
          maxLength={30}
          onChange={(e) => { setTag(e.target.value); setPage(1); }}
        />
      </div>
      {!list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.data.length ? (
        <EmptyState title="مشتری ثبت نشده است">
          <button className="op-btn primary" onClick={() => { write.reset(); setCreating(true); }}>ثبت اولین مشتری</button>
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {list.data.data.map((c) => (
            <div key={c.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={`/customers/${c.id}`}>{c.name}</Link>
                <small className="block">
                  <bdi dir="ltr">{c.phone ?? '—'}</bdi>
                  {c.email && <> · <bdi dir="ltr">{c.email}</bdi></>}
                  {' · '}ثبت‌نام {formatDateFa(c.createdAt)}
                  {c.tags.length > 0 && <> · برچسب: {c.tags.join('، ')}</>}
                </small>
              </span>
              <span className="c-row">
                <StatusPill status={c.status} />
                <span className="pill">{c.stats.orderCount} سفارش</span>
                <Points value={c.pointsBalance} />
              </span>
            </div>
          ))}
          <Pager meta={list.data.meta} onPage={setPage} />
        </section>
      )}

      {creating && (
        <Dialog title="ثبت مشتری جدید" close={() => setCreating(false)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const tags = field(f, 'tags')
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean);
              write.mutate(
                {
                  path: 'customers',
                  body: {
                    requestId: requestId(),
                    name: field(f, 'name'),
                    phone: field(f, 'phone') || undefined,
                    email: field(f, 'email') || undefined,
                    notes: field(f, 'notes') || undefined,
                    tags: tags.length ? tags : undefined,
                  },
                },
                { onSuccess: () => setCreating(false) },
              );
            }}
          >
            <label className="full">
              نام *
              <input name="name" required maxLength={120} />
            </label>
            <label>
              تلفن
              <input name="phone" maxLength={30} dir="ltr" placeholder="09…" />
            </label>
            <label>
              ایمیل
              <input name="email" type="email" maxLength={200} dir="ltr" />
            </label>
            <label className="full">
              برچسب‌ها (جداشده با ویرگول)
              <input name="tags" maxLength={300} placeholder="vip, regular" />
            </label>
            <label className="full">
              یادداشت
              <textarea name="notes" maxLength={2000} rows={3} />
            </label>
            <CrmError error={write.error} />
            <div className="c-row end gap">
              <button type="button" className="op-btn" onClick={() => setCreating(false)}>انصراف</button>
              <button type="submit" className="op-btn primary" disabled={write.isPending}>
                {write.isPending ? 'در حال ثبت…' : 'ثبت مشتری'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
