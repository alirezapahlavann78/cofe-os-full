'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  customerStatusLabels,
  ledgerTypeLabels,
  redemptionStatusLabels,
  segmentFieldLabels,
  segmentOpLabels,
  tierReasonLabels,
} from '@cafe/contracts';
import { Alert } from '@/components/inventory/UI';
import { crmError } from '@/lib/api/crm';

/** Section tabs for /customers (full-href entries, analytics lives under /crm). */
export function CustomersTabs() {
  const path = usePathname();
  return (
    <nav className="menu-tabs" aria-label="بخش‌های مشتریان">
      {[
        ['/customers', 'همه مشتریان'],
        ['/customers/segments', 'سگمنت‌ها'],
        ['/crm/analytics', 'تحلیل‌ها'],
      ].map(([href, label]) => (
        <Link key={href} aria-current={path === href ? 'page' : undefined} href={href}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Section tabs for /loyalty. */
export function LoyaltyTabs() {
  const path = usePathname();
  return (
    <nav className="menu-tabs" aria-label="بخش‌های وفاداری">
      {[
        ['/loyalty', 'نمای کلی'],
        ['/loyalty/points', 'گردش امتیاز'],
        ['/loyalty/tiers', 'سطح‌ها'],
        ['/loyalty/rewards', 'جایزه‌ها'],
        ['/loyalty/redemptions', 'سوابق صرف'],
      ].map(([href, label]) => (
        <Link key={href} aria-current={path === href ? 'page' : undefined} href={href}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** CRM-specific write errors (points, rewards, segments, customers). */
export function CrmError({ error }: { error: unknown }) {
  if (!error) return null;
  return <Alert>{crmError(error)}</Alert>;
}

export function StatusPill({ status }: { status: string }) {
  const tone = status === 'ACTIVE' || status === 'COMPLETED' ? '' : 'off';
  return <span className={`pill ${tone}`}>{customerStatusLabels[status as keyof typeof customerStatusLabels] ?? status}</span>;
}

export function LedgerType({ type }: { type: string }) {
  return <span className="pill">{ledgerTypeLabels[type as keyof typeof ledgerTypeLabels] ?? type}</span>;
}

export function RedemptionStatus({ status }: { status: string }) {
  return <span className={`pill${status === 'CANCELLED' ? ' off' : ''}`}>{redemptionStatusLabels[status as keyof typeof redemptionStatusLabels] ?? status}</span>;
}

export function TierReason({ reason }: { reason: string }) {
  return <span className="pill">{tierReasonLabels[reason as keyof typeof tierReasonLabels] ?? reason}</span>;
}

/** Compact KPI card re-using the finance card styles. */
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="surface inv-card">
      <small>{label}</small>
      <b>{value}</b>
      {hint && <small className="block">{hint}</small>}
    </div>
  );
}

export function segmentFieldLabel(field: string): string {
  return segmentFieldLabels[field as keyof typeof segmentFieldLabels] ?? field;
}

export function segmentOpLabel(op: string): string {
  return segmentOpLabels[op as keyof typeof segmentOpLabels] ?? op;
}

/** Points are integers — format with Persian digits, no currency. */
export function Points({ value }: { value: number }) {
  return <bdi dir="ltr">{value.toLocaleString('fa-IR')}</bdi>;
}
