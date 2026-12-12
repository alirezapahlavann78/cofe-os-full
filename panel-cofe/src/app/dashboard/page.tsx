'use client';
import Link from 'next/link';
import {
  ArrowUpLeft,
  ClipboardList,
  Clock3,
  Coffee,
  PackageCheck,
  AlertTriangle,
  ChefHat,
  type LucideIcon,
} from 'lucide-react';
import type { DashboardSummary } from '@cafe/contracts/orders';
import {
  PageHeader,
  OrderTable,
  LoadingSkeleton,
  EmptyState,
  ErrorState,
} from '@/components/orders/OrderViews';
import { useSummary, useOrders } from '@/hooks/orders/useOrders';
import { formatTimeFa, toFa } from '@/lib/i18n';

function DashboardStatCard({
  icon: Icon,
  label,
  count,
  tone,
  href,
}: {
  icon: LucideIcon;
  label: string;
  count: number;
  tone: string;
  href: string;
}) {
  return (
    <Link className={`surface stat ${tone}`} href={href}>
      <i>
        <Icon size={22} />
      </i>
      <div>
        <p>{label}</p>
        <b>{toFa(count)}</b>
      </div>
      <ArrowUpLeft size={17} />
    </Link>
  );
}
function Distribution({ data }: { data: DashboardSummary }) {
  const d = data.distribution;
  const parts: [string, number, string][] = [
    ['در جریان', d.PENDING + d.CONFIRMED + d.PREPARING + d.OUT_FOR_DELIVERY + d.DELIVERED, '#cf6738'],
    ['آماده', d.READY, '#e4ad56'],
    ['تکمیل شده', d.COMPLETED, '#338671'],
    ['لغو یا رد شده', d.CANCELLED + d.REJECTED, '#ac6772'],
  ];
  let offset = 0;
  const segments = parts.map(([, n, color]) => {
    const start = offset;
    offset += (100 * n) / (data.today || 1);
    return `${color} ${start}% ${offset}%`;
  });
  return (
    <section className="surface visual">
      <div className="panel-title">
        <h2>وضعیت سفارش‌های امروز</h2>
      </div>
      <div className="distribution">
        <div
          className="donut"
          style={{ background: data.today ? `conic-gradient(${segments.join(',')})` : '#f1eeeb' }}
        >
          <div>
            <b>{toFa(data.today)}</b>سفارش
          </div>
        </div>
        <ul>
          {parts.map(([name, count, color]) => (
            <li key={name}>
              <i style={{ background: color }} />
              {name}
              <strong>{toFa(count)}</strong>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
function Activity({ hourly }: { hourly: number[] }) {
  const max = Math.max(...hourly);
  const peak = hourly.indexOf(max);
  return (
    <section className="surface visual">
      <div className="panel-title">
        <h2>روند سفارش‌های امروز</h2>
        {max > 0 && <span>اوج سفارش‌ها: ساعت {toFa(peak)}</span>}
      </div>
      {max === 0 ? (
        <EmptyState title="امروز هنوز سفارشی ثبت نشده است" />
      ) : (
        <div className="activity" dir="ltr">
          {hourly.map((value, hour) => (
            <div key={hour} title={`ساعت ${toFa(hour)}: ${toFa(value)} سفارش`}>
              <i style={{ height: `${(value * 82) / max}%` }} className={value === max ? 'peak' : ''}>
                {value > 0 && <b>{toFa(value)}</b>}
              </i>
              <small>{hour % 3 === 0 ? toFa(String(hour).padStart(2, '0')) : ''}</small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
function Overview({ data }: { data: DashboardSummary }) {
  const { queue: q } = data;
  return (
    <>
      <div className="stats">
        <DashboardStatCard
          href="/orders"
          label="سفارش‌های امروز"
          count={data.today}
          icon={ClipboardList}
          tone="today"
        />
        <DashboardStatCard
          href="/kitchen"
          label="در انتظار تأیید"
          count={q.PENDING}
          icon={Clock3}
          tone="PENDING"
        />
        <DashboardStatCard
          href="/kitchen"
          label="در حال آماده‌سازی"
          count={q.PREPARING}
          icon={Coffee}
          tone="PREPARING"
        />
        <DashboardStatCard
          href="/kitchen"
          label="آماده تحویل"
          count={q.READY}
          icon={PackageCheck}
          tone="READY"
        />
      </div>
      <Link href="/kitchen" className="queue-link">
        <ChefHat size={19} />
        <strong>{toFa(q.PENDING + q.CONFIRMED + q.PREPARING + q.READY)} سفارش در برد</strong>
        <span>{toFa(q.CONFIRMED)} تأیید شده</span>
        {data.overdue > 0 && (
          <b>
            <AlertTriangle size={16} />
            {toFa(data.overdue)} سفارش با تأخیر
          </b>
        )}
        <em>
          مشاهده برد <ArrowUpLeft size={15} />
        </em>
      </Link>
      <div className="visuals">
        <Activity hourly={data.hourly} />
        <Distribution data={data} />
      </div>
    </>
  );
}
export default function DashboardPage() {
  const summary = useSummary();
  const recent = useOrders({ page: 1, limit: 6, sort: 'newest' });
  return (
    <>
      <PageHeader title="داشبورد عملیات" subtitle="خوش آمدید! وضعیت امروز کافه و صف‌های جاری را دنبال کنید.">
        {summary.isSuccess && (
          <small className="last-sync">آخرین بررسی {formatTimeFa(summary.data.asOf)}</small>
        )}
      </PageHeader>
      {summary.isError ? (
        <ErrorState retry={summary.refetch} />
      ) : summary.data ? (
        <Overview data={summary.data} />
      ) : (
        <LoadingSkeleton />
      )}
      <section className="surface">
        <div className="panel-title">
          <h2>تازه‌ترین سفارش‌ها</h2>
          <Link href="/orders">
            همه سفارش‌ها <ArrowUpLeft size={16} />
          </Link>
        </div>
        {recent.isError ? (
          <ErrorState retry={recent.refetch} />
        ) : recent.data ? (
          <OrderTable orders={recent.data.data} />
        ) : (
          <LoadingSkeleton />
        )}
      </section>
    </>
  );
}
