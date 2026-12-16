'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useRef } from 'react';
import { financeTabs, paymentMethodLabels, paymentStatusLabels, orderPaymentStatusLabels, expenseStatusLabels, refundStatusLabels, sessionStatusLabels, reconciliationStatusLabels, cashKindLabels } from '@cafe/contracts';
import { Alert } from '@/components/inventory/UI';
import { financeError } from '@/lib/api/finance';
import { formatMoney } from '@/lib/money';
import { toFa } from '@/lib/i18n';

/** Finance sub-tabs (mirrors the inventory Tabs component). */
export function FinanceTabs() {
  const path = usePathname();
  return (
    <nav className="menu-tabs" aria-label="بخش‌های مالی">
      {financeTabs.map(([url, label]) => (
        <Link key={url} aria-current={path === '/finance' + url ? 'page' : undefined} href={'/finance' + url}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

const labelMaps: Record<string, Record<string, string>> = {
  payment: paymentStatusLabels,
  orderPayment: orderPaymentStatusLabels,
  expense: expenseStatusLabels,
  refund: refundStatusLabels,
  session: sessionStatusLabels,
  reconciliation: reconciliationStatusLabels,
  kind: cashKindLabels,
};

const OK = ['COMPLETED', 'PAID', 'APPROVED', 'BALANCED', 'RESOLVED', 'CLOSED', 'ok'];
const OFF = ['FAILED', 'CANCELLED', 'REJECTED', 'DISCREPANCY', 'REFUNDED', 'off'];

/** Persian status pill with a semantic tone; `map` selects the label dictionary. */
export function StatusLabel({ status, map = 'payment' }: { status: string; map?: keyof typeof labelMaps | 'method' }) {
  const labels = map === 'method' ? paymentMethodLabels : labelMaps[map];
  const tone = OK.includes(status) ? 'free' : OFF.includes(status) ? 'off' : '';
  return <span className={`pill ${tone}`}>{labels?.[status] ?? status}</span>;
}

export function Money({ value, currency }: { value: string | number | null | undefined; currency?: string }) {
  if (value === null || value === undefined || value === '') return <span>—</span>;
  return <bdi>{formatMoney(String(value), currency ?? 'IRT')}</bdi>;
}

/** Date input value helper: today in the panel's local day format. */
export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Confirmation dialog for financial writes: the user sees the exact consequence and must
 * explicitly confirm — no money-moving action fires from a single click.
 */
export function ConfirmDialog({
  title, message, confirmLabel = 'تأیید', danger, busy, onConfirm, close, children,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  close: () => void;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog className="c-dialog" ref={ref} aria-label={title} onCancel={(e) => { if (busy) e.preventDefault(); else close(); }} onClose={close}>
      <div className="c-row spread">
        <h2>{title}</h2>
        <button type="button" aria-label="بستن" onClick={close} disabled={busy}>✕</button>
      </div>
      <p>{message}</p>
      {children}
      <div className="c-row" style={{ marginTop: 12 }}>
        <button type="button" className={`op-btn ${danger ? 'danger' : 'primary'}`} onClick={onConfirm} disabled={busy}>
          {busy ? 'در حال انجام…' : confirmLabel}
        </button>
        <button type="button" className="op-btn" onClick={close} disabled={busy}>انصراف</button>
      </div>
    </dialog>
  );
}

/** Compact key/value line used across finance detail cards. */
export function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="detail-line" style={{ justifyContent: 'space-between' }}>
      <span>{label}</span>
      <span>{children}</span>
    </div>
  );
}

export function KpiCard({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: 'ok' | 'off' }) {
  return (
    <div className={`surface inv-card${tone ? ' ' + tone : ''}`}>
      <small>{label}</small>
      <b>{value}</b>
      {hint && <small className="block">{hint}</small>}
    </div>
  );
}

/** Finance-specific write errors (overpayment, sessions, refund headroom, …). */
export function FinanceWriteError({ error }: { error: unknown }) {
  if (!error) return null;
  return <Alert>{financeError(error)}</Alert>;
}

/** Persian number + date helpers re-exported for finance pages. */
export { toFa };
