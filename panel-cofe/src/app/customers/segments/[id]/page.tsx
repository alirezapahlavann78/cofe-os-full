'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { CustomerView, Paged, SegmentStatistics, SegmentView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader } from '@/components/orders/OrderViews';
import { Load, Pager, Alert } from '@/components/inventory/UI';
import { CustomersTabs, CrmError, StatusPill, Points, Stat, segmentFieldLabel, segmentOpLabel } from '@/components/crm/UI';
import { query, requestId, useCrm, useCrmWrite } from '@/lib/api/crm';
import { formatDateFa } from '@/lib/i18n';

function renderConditions(node: unknown, depth = 0): string {
  if (!node || typeof node !== 'object') return '';
  const g = node as { op?: string; conditions?: unknown[]; field?: string; value?: unknown };
  if (g.field) return `${segmentFieldLabel(g.field)} ${segmentOpLabel(String(g.op))} ${Array.isArray(g.value) ? g.value.join('، ') : String(g.value)}`;
  const parts = (g.conditions ?? []).map((c) => renderConditions(c, depth + 1));
  const joiner = g.op === 'OR' ? ' یا ' : ' و ';
  const body = parts.join(joiner);
  return depth > 0 && parts.length > 1 ? `(${body})` : body;
}

/** Segment detail: definition, statistics and a membership preview from real data. */
export default function SegmentDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { manage } = useCafeRole();
  const [page, setPage] = useState(1);
  const segment = useCrm<SegmentView>(`customers/segments/${id}`);
  const stats = useCrm<SegmentStatistics>(`customers/segments/${id}/statistics`);
  const members = useCrm<Paged<CustomerView>>(`customers/segments/${id}/members` + query({ page, limit: 10 }));
  const write = useCrmWrite();

  if (segment.isPending || segment.isError) return <Load query={segment} />;
  const s = segment.data;

  return (
    <>
      <PageHeader title={s.name} subtitle={s.description || 'سگمنت مشتریان'}>
        {manage && (
          <button
            className="op-btn"
            disabled={write.isPending}
            onClick={() =>
              write.mutate(
                {
                  path: `customers/segments/${id}`,
                  method: 'PUT',
                  body: {
                    requestId: requestId(),
                    name: s.name,
                    description: s.description || undefined,
                    conditions: s.conditions,
                    isActive: !s.isActive,
                  },
                },
                { onSuccess: () => void segment.refetch() },
              )
            }
          >
            {s.isActive ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
          </button>
        )}
      </PageHeader>
      <CustomersTabs />

      <div className="inv-kpis">
        <Stat
          label="اعضا"
          value={stats.isSuccess ? stats.data.memberCount : '…'}
          hint={stats.isSuccess ? `از ${stats.data.totalCustomers} مشتری` : undefined}
        />
        <Stat label="وضعیت" value={s.isActive ? 'فعال' : 'غیرفعال'} />
        <Stat label="ایجاد" value={formatDateFa(s.createdAt)} />
      </div>

      <div className="surface" style={{ padding: 16, marginBottom: 14 }}>
        <h3 style={{ marginBottom: 8 }}>شرط‌ها</h3>
        <p style={{ fontFamily: 'monospace', direction: 'ltr', textAlign: 'left', fontSize: 13 }}>
          {renderConditions(s.conditions)}
        </p>
        <details>
          <summary>نمای JSON</summary>
          <pre dir="ltr" style={{ textAlign: 'left', overflowX: 'auto' }}>{JSON.stringify(s.conditions, null, 2)}</pre>
        </details>
      </div>

      <h3 style={{ margin: '0 0 10px' }}>پیش‌نمایش اعضا</h3>
      {!members.isSuccess ? (
        <Load query={members} />
      ) : !members.data.data.length ? (
        <Alert>هیچ مشتری‌ای با این شرط‌ها مطابقت ندارد.</Alert>
      ) : (
        <section className="surface c-list">
          {members.data.data.map((c) => (
            <div key={c.id} className="c-row spread" style={{ padding: '10px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={`/customers/${c.id}`}>{c.name}</Link>
                <small className="block">
                  <bdi dir="ltr">{c.phone ?? '—'}</bdi> · {c.stats.orderCount} سفارش · {formatDateFa(c.createdAt)}
                </small>
              </span>
              <span className="c-row">
                <StatusPill status={c.status} />
                <Points value={c.pointsBalance} />
              </span>
            </div>
          ))}
          <Pager meta={members.data.meta} onPage={setPage} />
        </section>
      )}
      <CrmError error={write.error} />
    </>
  );
}
