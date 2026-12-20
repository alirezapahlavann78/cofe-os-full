'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { Paged, SegmentView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Dialog, field, Alert } from '@/components/inventory/UI';
import { CustomersTabs, CrmError } from '@/components/crm/UI';
import { requestId, useCrm, useCrmWrite } from '@/lib/api/crm';
import { formatDateFa } from '@/lib/i18n';

const FIELDS = ['status', 'tags', 'createdDays', 'totalOrders', 'totalSpend', 'lastOrderDays', 'avgOrderValue', 'tier', 'points'];
const FIELD_LABELS: Record<string, string> = {
  status: 'وضعیت مشتری', tags: 'برچسب‌ها', createdDays: 'روز از ثبت‌نام', totalOrders: 'تعداد سفارش',
  totalSpend: 'مبلغ کل خرید', lastOrderDays: 'روز از آخرین سفارش', avgOrderValue: 'میانگین سبد',
  tier: 'سطح عضویت', points: 'موجودی امتیاز',
};
const OPS = ['eq', 'neq', 'gte', 'lte', 'in', 'contains', 'not_contains'];
const OP_LABELS: Record<string, string> = {
  eq: 'برابر', neq: 'نابرابر', gte: 'بزرگتر مساوی', lte: 'کوچکتر مساوی',
  in: 'در میان', contains: 'شامل', not_contains: 'شامل نمی‌شود',
};
const NUMERIC = new Set(['createdDays', 'totalOrders', 'totalSpend', 'lastOrderDays', 'avgOrderValue', 'points']);

type Row =
  | { kind: 'cond'; id: number; field: string; op: string; value: string }
  | { kind: 'group'; id: number; op: 'AND' | 'OR'; rows: Row[] };

let seq = 1;
function cond(field = 'totalOrders', op = 'gte', value = ''): Row {
  return { kind: 'cond', id: seq++, field, op, value };
}
function group(op: 'AND' | 'OR' = 'OR', rows: Row[] = [cond()]): Row {
  return { kind: 'group', id: seq++, op, rows };
}

function toJson(row: Row): unknown {
  if (row.kind === 'cond') {
    const value = row.op === 'in' ? row.value.split(',').map((v) => v.trim()).filter(Boolean)
      : NUMERIC.has(row.field) && row.op !== 'contains' && row.op !== 'not_contains'
        ? Number(row.value)
        : row.value;
    return { field: row.field, op: row.op, value };
  }
  return { op: row.op, conditions: row.rows.map(toJson) };
}

function ConditionRow({ row, onChange, onRemove, depth }: { row: Row; onChange: (r: Row) => void; onRemove: () => void; depth: number }) {
  if (row.kind === 'group') {
    return (
      <div className="surface" style={{ padding: 10, margin: '8px 0', borderRight: depth ? '3px solid var(--accent)' : undefined }}>
        <div className="c-row gap">
          <select aria-label="نوع گروه" value={row.op} onChange={(e) => onChange({ ...row, op: e.target.value as 'AND' | 'OR' })}>
            <option value="AND">همه (AND)</option>
            <option value="OR">هرکدام (OR)</option>
          </select>
          <button type="button" className="op-btn" onClick={() => onChange({ ...row, rows: [...row.rows, cond()] })}>+ شرط</button>
          {depth > 0 && (
            <button type="button" className="op-btn" onClick={onRemove} aria-label="حذف گروه"><Trash2 size={15} /></button>
          )}
        </div>
        {row.rows.map((child, i) => (
          <ConditionRow
            key={child.id}
            row={child}
            depth={depth + 1}
            onChange={(r) => {
              const rows = [...row.rows];
              rows[i] = r;
              onChange({ ...row, rows });
            }}
            onRemove={() => onChange({ ...row, rows: row.rows.filter((_, j) => j !== i) })}
          />
        ))}
      </div>
    );
  }
  return (
    <div className="c-row gap" style={{ margin: '6px 0' }}>
      <select aria-label="فیلد" value={row.field} onChange={(e) => onChange({ ...row, field: e.target.value, op: e.target.value === 'status' || e.target.value === 'tier' || e.target.value === 'tags' ? 'eq' : 'gte' })}>
        {FIELDS.map((f) => <option key={f} value={f}>{FIELD_LABELS[f]}</option>)}
      </select>
      <select aria-label="عملگر" value={row.op} onChange={(e) => onChange({ ...row, op: e.target.value })}>
        {OPS.map((o) => <option key={o} value={o}>{OP_LABELS[o]}</option>)}
      </select>
      <input
        aria-label="مقدار"
        value={row.value}
        required={row.op !== 'contains' && row.op !== 'not_contains'}
        dir={NUMERIC.has(row.field) ? 'ltr' : undefined}
        placeholder={row.op === 'in' ? 'مقادیر جداشده با ویرگول' : 'مقدار'}
        onChange={(e) => onChange({ ...row, value: e.target.value })}
      />
      <button type="button" className="op-btn" onClick={onRemove} aria-label="حذف شرط"><Trash2 size={15} /></button>
    </div>
  );
}

type JsonCond = { field: string; op: string; value?: unknown };
type JsonGroup = { op: 'AND' | 'OR'; conditions?: Array<JsonCond | JsonGroup> };

function fromJson(node: JsonCond | JsonGroup): Row {
  if ('field' in node) {
    return { kind: 'cond', id: seq++, field: node.field, op: node.op, value: Array.isArray(node.value) ? node.value.join(', ') : String(node.value ?? '') };
  }
  const conditions = (node.conditions ?? []).map(fromJson);
  return { kind: 'group', id: seq++, op: node.op ?? 'AND', rows: conditions.length ? conditions : [cond()] };
}

function SegmentDialog({
  initial, path, method, close, write,
}: {
  initial?: SegmentView;
  path: string;
  method: string;
  close: () => void;
  write: ReturnType<typeof useCrmWrite>;
}) {
  const [root, setRoot] = useState<Row>(() =>
    initial ? fromJson(initial.conditions as unknown as JsonGroup) : group('AND'),
  );
  return (
    <Dialog title={initial ? 'ویرایش سگمنت' : 'سگمنت جدید'} close={close}>
      <form
        className="inv-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          write.mutate(
            {
              path,
              method,
              body: {
                requestId: requestId(),
                name: field(f, 'name'),
                description: field(f, 'description') || undefined,
                conditions: toJson(root),
              },
            },
            { onSuccess: close },
          );
        }}
      >
        <label className="full">
          نام *
          <input name="name" required maxLength={100} defaultValue={initial?.name} />
        </label>
        <label className="full">
          توضیح
          <input name="description" maxLength={1000} defaultValue={initial?.description} />
        </label>
        <fieldset className="full" style={{ border: '1px solid var(--rule)', borderRadius: 8, padding: 10 }}>
          <legend>شرط‌ها</legend>
          <ConditionRow row={root} depth={0} onChange={setRoot} onRemove={() => undefined} />
          <button
            type="button"
            className="op-btn"
            onClick={() => root.kind === 'group' && setRoot({ ...root, rows: [...root.rows, group('OR')] })}
          >
            + گروه شرطی (AND/OR)
          </button>
        </fieldset>
        <CrmError error={write.error} />
        <div className="c-row end gap">
          <button type="button" className="op-btn" onClick={close}>انصراف</button>
          <button type="submit" className="op-btn primary" disabled={write.isPending}>ذخیره سگمنت</button>
        </div>
      </form>
    </Dialog>
  );
}

/** Segments: configurable AND/OR condition groups with real DB-backed statistics. */
export default function SegmentsPage() {
  const { manage } = useCafeRole();
  const [dialog, setDialog] = useState<null | { mode: 'create' } | { mode: 'edit'; segment: SegmentView }>(null);
  const [deleting, setDeleting] = useState<SegmentView | null>(null);
  const list = useCrm<Paged<SegmentView>>('customers/segments');
  const write = useCrmWrite();

  return (
    <>
      <PageHeader title="سگمنت‌های مشتریان" subtitle="شرط‌های پویا روی داده واقعی سفارش‌ها، امتیاز و سطح عضویت">
        {manage && (
          <button className="op-btn primary" onClick={() => { write.reset(); setDialog({ mode: 'create' }); }}>
            <Plus size={17} /> سگمنت جدید
          </button>
        )}
      </PageHeader>
      <CustomersTabs />
      {!list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.data.length ? (
        <EmptyState title="سگمنتی تعریف نشده است">
          {manage && (
            <button className="op-btn primary" onClick={() => { write.reset(); setDialog({ mode: 'create' }); }}>اولین سگمنت</button>
          )}
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {list.data.data.map((s) => (
            <div key={s.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={`/customers/segments/${s.id}`}>{s.name}</Link>
                <small className="block">
                  {s.description || 'بدون توضیح'} · {formatDateFa(s.createdAt)}
                  {!s.isActive && ' · غیرفعال'}
                </small>
              </span>
              {manage && (
                <span className="c-row">
                  <button className="op-btn" aria-label="ویرایش" onClick={() => { write.reset(); setDialog({ mode: 'edit', segment: s }); }}>
                    <Pencil size={15} />
                  </button>
                  <button className="op-btn" aria-label="حذف" onClick={() => setDeleting(s)}>
                    <Trash2 size={15} />
                  </button>
                </span>
              )}
            </div>
          ))}
        </section>
      )}

      {dialog && (
        <SegmentDialog
          initial={dialog.mode === 'edit' ? dialog.segment : undefined}
          path={dialog.mode === 'edit' ? `customers/segments/${dialog.segment.id}` : 'customers/segments'}
          method={dialog.mode === 'edit' ? 'PUT' : 'POST'}
          close={() => setDialog(null)}
          write={write}
        />
      )}

      {deleting && (
        <Dialog title="حذف سگمنت" close={() => setDeleting(null)}>
          <Alert>سگمنت «{deleting.name}» حذف می‌شود؛ خود مشتریان حذف نمی‌شوند. ادامه می‌دهید؟</Alert>
          <CrmError error={write.error} />
          <div className="c-row end gap" style={{ marginTop: 10 }}>
            <button className="op-btn" onClick={() => setDeleting(null)}>انصراف</button>
            <button
              className="op-btn primary"
              disabled={write.isPending}
              onClick={() =>
                write.mutate(
                  { path: `customers/segments/${deleting.id}`, method: 'DELETE', body: { requestId: requestId() } },
                  { onSuccess: () => setDeleting(null) },
                )
              }
            >
              حذف
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
