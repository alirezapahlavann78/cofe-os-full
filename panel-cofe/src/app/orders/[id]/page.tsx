'use client';
import { useParams } from 'next/navigation';
import { channels } from '@cafe/contracts';
import Link from 'next/link';
import { ArrowRight, Store, UserRound } from 'lucide-react';
import type { OrderResponseDto as Order } from '@cafe/contracts/orders';
import { useOrder } from '@/hooks/orders/useOrders';
import {
  OrderStatusBadge,
  OrderActions,
  PageHeader,
  ErrorState,
  LoadingSkeleton,
  shortId,
} from '@/components/orders/OrderViews';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';
import { PAYMENT_METHOD_LABELS } from '@/types/frontend';
import { OrderPaymentPanel } from '@/components/orders/OrderPayments';

function OrderDetailsPanel({ order: o }: { order: Order }) {
  const money = (v: string) => formatMoney(v, o.currency);
  return (
    <>
      <PageHeader
        title={
          <>
            سفارش <bdi dir="ltr">#{shortId(o)}</bdi>
          </>
        }
        subtitle={formatDateFa(o.createdAt)}
      >
        <OrderStatusBadge status={o.status} />
      </PageHeader>
      <div className="detail-grid">
        <section className="surface padded">
          <h2>اقلام سفارش</h2>
          {o.items.map((item) => (
            <div key={item.id} className="detail-line">
              <div>
                <strong>{item.productNameSnapshot}</strong>
                <p>
                  {[item.variantSnapshot?.name, ...item.modifiersSnapshot.map((m) => m.name), item.note]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p>
                  {toFa(item.quantity)} × {money(item.unitPriceSnapshot)}
                </p>
              </div>
              <bdi>{money(item.subtotal)}</bdi>
            </div>
          ))}
          <div className="receipt">
            {[
              ['جمع اقلام', o.subtotal],
              ['تخفیف', o.discount],
              ['هزینه ارسال', o.deliveryFee],
              ['مبلغ نهایی', o.total],
            ].map(([label, amount]) => (
              <div key={label}>
                {label}
                <bdi>{money(amount)}</bdi>
              </div>
            ))}
          </div>
          <OrderActions order={o} />
        </section>
        <aside className="surface padded">
          <h2>اطلاعات سفارش</h2>
          <p>
            <Store size={18} />
            {o.cafeName}
          </p>
          <p>
            <UserRound size={18} />
            ثبت‌کننده: {o.customer?.name || '—'}
          </p>
          <p>
            {o.channel && channels[o.channel]} {o.tableName}
          </p>
          <p>روش پرداخت: {PAYMENT_METHOD_LABELS[o.paymentMethod]}</p>
          <p>
            شناسه: <bdi dir="ltr">{o.id}</bdi>
          </p>
          <p>آخرین تغییر: {formatDateFa(o.updatedAt)}</p>
          {o.customerNote && <blockquote>یادداشت: {o.customerNote}</blockquote>}
          {o.rejectionReason && <blockquote>دلیل رد: {o.rejectionReason}</blockquote>}
        </aside>
      </div>
      <OrderPaymentPanel orderId={o.id} currency={o.currency} />
    </>
  );
}
export default function OrderDetailPage() {
  const result = useOrder(String(useParams().id));
  return (
    <>
      <Link href="/orders" className="back-link">
        <ArrowRight size={16} />
        فهرست سفارش‌ها
      </Link>
      {result.isError ? (
        <ErrorState retry={result.refetch} />
      ) : result.data ? (
        <OrderDetailsPanel order={result.data} />
      ) : (
        <LoadingSkeleton />
      )}
    </>
  );
}
