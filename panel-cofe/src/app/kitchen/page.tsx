'use client';
import { useEffect, useState } from 'react';
import { channels } from '@cafe/contracts';
import Link from 'next/link';
import { Clock3, ChevronLeft, StickyNote } from 'lucide-react';
import { KITCHEN_STATUSES, type OrderResponseDto as Order } from '@cafe/contracts/orders';
import { useOrders } from '@/hooks/orders/useOrders';
import { STATUS_CONFIG } from '@/lib/status';
import { toFa } from '@/lib/i18n';
import {
  PageHeader,
  LoadingSkeleton,
  ErrorState,
  OrderActions,
  OrderPagination,
  EmptyState,
  shortId,
  OrderStatusBadge,
} from '@/components/orders/OrderViews';

function KitchenOrderCard({ order, now }: { order: Order; now: number }) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(order.createdAt)) / 60000));
  const delayed =
    order.status !== 'READY' &&
    order.estimatedPreparationTime > 0 &&
    minutes >= order.estimatedPreparationTime;
  return (
    <article className={`surface ticket ${delayed ? 'delayed' : ''}`}>
      <Link href={`/orders/${order.id}`}>
        <bdi dir="ltr">#{shortId(order)}</bdi>
        <ChevronLeft size={17} />
      </Link>
      {order.channel && (
        <strong>
          {channels[order.channel]} · {order.tableName}
        </strong>
      )}
      <div className="ticket-info">
        <OrderStatusBadge status={order.status} />
        <span>
          <Clock3 size={14} />
          {toFa(minutes)} دقیقه
        </span>
      </div>
      {delayed && <small>زمان آماده‌سازی گذشته است</small>}
      <ul>
        {order.items.map((i) => (
          <li key={i.id}>
            <b>{toFa(i.quantity)}</b>
            <span>
              {i.productNameSnapshot}
              <small className="block">
                {[i.variantSnapshot?.name, ...i.modifiersSnapshot.map((m) => m.name), i.note]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
          </li>
        ))}
      </ul>
      {order.customerNote && (
        <blockquote>
          <StickyNote size={15} />
          {order.customerNote}
        </blockquote>
      )}
      <OrderActions order={order} quick />
    </article>
  );
}
function KitchenBoardColumn({ status, now }: { status: (typeof KITCHEN_STATUSES)[number]; now: number }) {
  const [page, setPage] = useState(1);
  const result = useOrders({ page, limit: 20, status, sort: 'oldest' });
  return (
    <section id={status} className={`board-column ${status}`}>
      <h2>
        {STATUS_CONFIG[status].label}
        <span>{result.isSuccess ? toFa(result.data.meta.total) : '—'}</span>
      </h2>
      {result.isError ? (
        <ErrorState retry={result.refetch} />
      ) : !result.data ? (
        <LoadingSkeleton />
      ) : (
        <>
          {result.data.data.length ? (
            result.data.data.map((order) => <KitchenOrderCard key={order.id} order={order} now={now} />)
          ) : (
            <EmptyState title="صف خالی است" />
          )}
          <OrderPagination meta={result.data.meta} onPage={setPage} />
        </>
      )}
    </section>
  );
}
export default function KitchenPage() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  return (
    <>
      <PageHeader
        title="برد آماده‌سازی"
        subtitle="قدیمی‌ترین سفارش‌ها در ابتدای هر صف · بررسی خودکار هر ۱۰ ثانیه"
      />
      <div className="board">
        {KITCHEN_STATUSES.map((status) => (
          <KitchenBoardColumn key={status} status={status} now={now} />
        ))}
      </div>
    </>
  );
}
