'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import type { OrderListResponseDto, OrderResponseDto as Order, OrderStatus } from '@cafe/contracts/orders';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Inbox,
  RefreshCw,
  LoaderCircle,
  CalendarDays,
} from 'lucide-react';
import { ApiError } from '@/lib/api/client';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';
import { STATUS_CONFIG } from '@/lib/status';
import { useTransition } from '@/hooks/orders/useOrders';
import { OPERATIONS_ZONE } from '@cafe/contracts/orders';

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: ReactNode;
  subtitle?: string;
  children?: ReactNode;
}) {
  const cache = useQueryClient();
  const loading = useIsFetching() > 0;
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(tick);
  }, []);
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="head-tools">
        {children}
        <span className="ops-date">
          <CalendarDays size={17} />
          {now.toLocaleDateString('fa-IR', {
            timeZone: OPERATIONS_ZONE,
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })}
        </span>
        <button
          className="op-btn"
          aria-label="به‌روزرسانی"
          title="به‌روزرسانی"
          disabled={loading}
          onClick={() => cache.invalidateQueries({ queryKey: ['operations'] })}
        >
          <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>
    </div>
  );
}
export function EmptyState({
  title = 'سفارشی پیدا نشد',
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="ops-empty">
      <Inbox size={30} />
      <strong>{title}</strong>
      {children}
    </div>
  );
}
export function LoadingSkeleton() {
  return (
    <div className="skeleton motion-safe:animate-pulse" role="status" aria-label="در حال دریافت اطلاعات">
      <i />
      <i />
      <i />
    </div>
  );
}
export function ErrorState({ retry }: { retry: () => unknown }) {
  return (
    <div role="alert" className="ops-empty">
      <AlertCircle size={24} />
      دریافت اطلاعات انجام نشد.
      <button className="op-btn" onClick={() => retry()}>
        تلاش دوباره
      </button>
    </div>
  );
}
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`order-badge ${status}`}>{STATUS_CONFIG[status].label}</span>;
}
export const shortId = (order: Order) => order.orderNumber ?? order.id.slice(-8);
export function OrderTable({ orders }: { orders: Order[] }) {
  if (!orders.length) return <EmptyState />;
  return (
    <div className="ops-table">
      <table>
        <thead>
          <tr>
            {['شناسه سفارش', 'ثبت‌کننده', 'تعداد اقلام', 'مبلغ کل', 'وضعیت', 'زمان ثبت', 'جزئیات'].map(
              (label) => (
                <th key={label}>{label}</th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td>
                <Link title={order.id} href={`/orders/${order.id}`}>
                  <bdi dir="ltr">#{shortId(order)}</bdi>
                </Link>
              </td>
              <td>{order.customer?.name || '—'}</td>
              <td>{toFa(order.items.reduce((n, i) => n + i.quantity, 0))} قلم</td>
              <td>
                <bdi>{formatMoney(order.total, order.currency)}</bdi>
              </td>
              <td>
                <OrderStatusBadge status={order.status} />
              </td>
              <td>{formatDateFa(order.createdAt)}</td>
              <td>
                <Link aria-label={`جزئیات ${shortId(order)}`} href={`/orders/${order.id}`}>
                  <ChevronLeft size={18} />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function OrderPagination({
  meta,
  onPage,
}: {
  meta: OrderListResponseDto['meta'];
  onPage: (n: number) => void;
}) {
  const { page, totalPages } = meta;
  if (totalPages <= 1 && page === 1) return null;
  return (
    <div className="pagination">
      <button className="op-btn" aria-label="صفحه قبل" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronRight size={16} />
      </button>
      <span>
        صفحه {toFa(page)} از {toFa(totalPages)}
      </span>
      <button
        className="op-btn"
        aria-label="صفحه بعد"
        disabled={page >= totalPages}
        onClick={() => onPage(page + 1)}
      >
        <ChevronLeft size={16} />
      </button>
    </div>
  );
}
const actions: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: 'تأیید سفارش',
  PREPARING: 'شروع آماده‌سازی',
  READY: 'آماده شد',
  OUT_FOR_DELIVERY: 'ارسال با پیک',
  DELIVERED: 'ثبت تحویل',
  COMPLETED: 'تکمیل سفارش',
  CANCELLED: 'لغو سفارش',
  REJECTED: 'رد سفارش',
};
export function OrderActions({ order, quick = false }: { order: Order; quick?: boolean }) {
  const [confirm, setConfirm] = useState<OrderStatus>();
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const mutation = useTransition(order);
  const busy = mutation.isPending;
  const submitting = useRef(false);
  const targets = order.allowedStatuses ?? [];
  function send(status: OrderStatus) {
    if (busy || submitting.current) return;
    submitting.current = true;
    setConfirm(undefined);
    mutation.mutate(
      {
        status,
        expectedStatus: order.status,
        ...(status === 'REJECTED' ? { rejectionReason: reason.trim() } : {}),
      },
      {
        onSettled: () => {
          submitting.current = false;
        },
      },
    );
  }
  useEffect(() => {
    if (confirm) dialog.current?.showModal();
  }, [confirm]);
  useEffect(() => {
    setConfirm(undefined);
  }, [order.status]);
  return (
    <div className="order-actions">
      {targets.map((status) => {
        const danger = status === 'REJECTED' || status === 'CANCELLED';
        if (quick && danger) return null;
        return (
          <button
            key={status}
            className={`op-btn ${danger ? 'danger' : 'primary'}`}
            disabled={busy}
            onClick={() => {
              if (danger) {
                setReason('');
                setConfirm(status);
              } else send(status);
            }}
          >
            {busy && <LoaderCircle className="animate-spin" size={15} />}
            {status === 'OUT_FOR_DELIVERY' && order.channel && order.channel !== 'ONLINE'
              ? 'شروع تحویل'
              : actions[status]}
          </button>
        );
      })}
      {confirm && (
        <dialog
          className="action-dialog"
          aria-labelledby="dialog-label"
          ref={dialog}
          onCancel={() => setConfirm(undefined)}
        >
          <h2 id="dialog-label">
            {actions[confirm]} <bdi>#{shortId(order)}</bdi>؟
          </h2>
          <p>این اقدام قابل بازگشت نیست.</p>
          {confirm === 'REJECTED' && (
            <label>
              دلیل رد سفارش
              <textarea value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
          <div className="flex gap-3">
            <button className="op-btn" onClick={() => setConfirm(undefined)}>
              انصراف
            </button>
            <button
              className="op-btn danger"
              disabled={
                busy || !targets.includes(confirm) || (confirm === 'REJECTED' && reason.trim().length < 3)
              }
              onClick={() => send(confirm)}
            >
              تأیید نهایی
            </button>
          </div>
        </dialog>
      )}
      {mutation.isError && (
        <p role="alert">
          {mutation.error instanceof ApiError && mutation.error.status === 409
            ? 'وضعیت سفارش تغییر کرده است. اطلاعات را بررسی کنید.'
            : 'تغییر وضعیت انجام نشد. وضعیت فعلی را بررسی کنید.'}
        </p>
      )}
      {!quick && !targets.length && !mutation.isError && <p>اقدام دیگری برای این سفارش در دسترس نیست.</p>}
    </div>
  );
}
