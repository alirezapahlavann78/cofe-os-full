'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { paymentMethodLabels, type ReconciliationView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader } from '@/components/orders/OrderViews';
import { Load } from '@/components/inventory/UI';
import { FinanceTabs, StatusLabel, Money, ConfirmDialog, FinanceWriteError, KV, toFa } from '@/components/finance/UI';
import { requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';
import { formatDateFa } from '@/lib/i18n';

type Snapshot = {
  payments?: string[];
  refunds?: string[];
  expenses?: string[];
  sessions?: { id: string; expected: string; counted: string; discrepancy: string }[];
  orders?: string[];
  openSessionsAtClose?: number;
  rule?: string;
};

/** Immutable reconciliation snapshot with evaluated sources and manager resolve action. */
export default function ReconciliationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { manage } = useCafeRole();
  const rec = useFinance<ReconciliationView>('finance/reconciliation/' + id);
  const write = useFinanceWrite();
  const [resolving, setResolving] = useState(false);

  const r = rec.data;
  const snapshot = (r?.snapshot ?? {}) as Snapshot;

  return (
    <>
      <PageHeader
        title={<>مغایرت {r?.date ?? ''} {r?.branchName ? `· ${r.branchName}` : ''}</>}
        subtitle={r ? `محاسبه ${formatDateFa(r.computedAt)}` : undefined}
      >
        <Link className="op-btn" href="/finance/reconciliation">بازگشت</Link>
      </PageHeader>
      <FinanceTabs />
      {!rec.isSuccess || !r ? (
        <Load query={rec} />
      ) : (
        <>
          <div className="detail-grid">
            <section className="surface padded">
              <h2>خلاصه</h2>
              <KV label="وضعیت"><StatusLabel status={r.status} map="reconciliation" /></KV>
              <KV label="پرداخت‌ها"><Money value={r.paymentsTotal} currency={r.currency} /></KV>
              <KV label="استردادها"><Money value={r.refundsTotal} currency={r.currency} /></KV>
              <KV label="هزینه‌ها"><Money value={r.expensesTotal} currency={r.currency} /></KV>
              <KV label="باقی‌مانده سفارش‌ها"><Money value={r.outstandingTotal} currency={r.currency} /></KV>
              <KV label="یادداشت">{r.note || '—'}</KV>
              {r.resolvedBy && <KV label="تسویه‌شده توسط">{r.resolvedBy} · {formatDateFa(r.resolvedAt!)}</KV>}
            </section>
            <section className="surface padded">
              <h2>تراز نقدی</h2>
              <KV label="انتظار سیستم"><Money value={r.expectedCash} currency={r.currency} /></KV>
              <KV label="شمارش‌شده"><Money value={r.recordedCash} currency={r.currency} /></KV>
              <KV label="مغایرت">
                <b><Money value={r.discrepancy} currency={r.currency} /></b>
              </KV>
              {snapshot.rule && <p className="small">{snapshot.rule}</p>}
              {manage && r.status === 'DISCREPANCY' && (
                <div className="c-row" style={{ marginTop: 8 }}>
                  <button className="op-btn primary" onClick={() => { write.reset(); setResolving(true); }}>ثبت تسویه</button>
                </div>
              )}
            </section>
          </div>

          <section className="surface padded" style={{ marginTop: 16 }}>
            <h2>پرداخت‌ها به تفکیک روش</h2>
            <table>
              <thead><tr><th>روش</th><th>مبلغ</th><th>تعداد</th></tr></thead>
              <tbody>
                {Object.entries(r.paymentsByMethod ?? {}).map(([m, v]) => (
                  <tr key={m}>
                    <td>{paymentMethodLabels[m] ?? m}</td>
                    <td><Money value={v.total} currency={r.currency} /></td>
                    <td>{toFa(v.count)}</td>
                  </tr>
                ))}
                {!Object.keys(r.paymentsByMethod ?? {}).length && <tr><td colSpan={3}>پرداختی ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </section>

          <section className="surface padded" style={{ marginTop: 16 }}>
            <h2>منابع ارزیابی‌شده (نگه‌داشته‌شده در سند)</h2>
            <ul>
              <li>{toFa(snapshot.payments?.length ?? 0)} پرداخت</li>
              <li>{toFa(snapshot.refunds?.length ?? 0)} استرداد</li>
              <li>{toFa(snapshot.expenses?.length ?? 0)} هزینه تأییدشده</li>
              <li>{toFa(snapshot.orders?.length ?? 0)} سفارش</li>
              <li>{toFa(snapshot.sessions?.length ?? 0)} شیفت بسته‌شده · {toFa(snapshot.openSessionsAtClose ?? 0)} شیفت باز هنگام محاسبه</li>
            </ul>
            {!!snapshot.sessions?.length && (
              <table>
                <thead><tr><th>شیفت</th><th>انتظار</th><th>شمارش</th><th>مغایرت</th></tr></thead>
                <tbody>
                  {snapshot.sessions.map((s) => (
                    <tr key={s.id}>
                      <td><bdi dir="ltr">{s.id.slice(-8)}</bdi></td>
                      <td><Money value={s.expected} currency={r.currency} /></td>
                      <td><Money value={s.counted} currency={r.currency} /></td>
                      <td><Money value={s.discrepancy} currency={r.currency} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      {resolving && r && (
        <ConfirmDialog
          title="ثبت تسویه مغایرت"
          message={`سند مغایرت ${r.date} به‌عنوان «تسویه‌شده» علامت می‌خورد. ارقام و منابع سند دست‌نخورده باقی می‌مانند (از سمت پایگاه‌داده هم محافظت شده).`}
          confirmLabel="ثبت تسویه"
          busy={write.isPending}
          close={() => setResolving(false)}
          onConfirm={() =>
            write.mutate(
              { path: `finance/reconciliation/${id}/resolve`, body: { requestId: requestId(), note: 'تسویه شد' } },
              { onSuccess: () => { setResolving(false); void rec.refetch(); } },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </>
  );
}
