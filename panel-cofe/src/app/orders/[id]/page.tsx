'use client';

import Link from 'next/link';
import { ArrowRight, LoaderCircle } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useOrder } from '@/hooks/orders/useOrders';
import { EmptyState, OrderDetail } from '@/components/orders/OrderViews';

export default function OrderDetailPage() {
  const params = useParams();
  const id = String(params.id ?? '');
  const { order, loading, error, reload } = useOrder(id);

  if (loading) {
    return <div className="grid place-items-center rounded-2xl border border-dashed border-slate-300 bg-white py-24 text-sm text-slate-500"><LoaderCircle className="animate-spin" size={22} /><span className="mr-2">در حال دریافت جزئیات سفارش...</span></div>;
  }

  if (error || !order) {
    return <EmptyState title="سفارش پیدا نشد" description={error ?? 'سفارش درخواست‌شده وجود ندارد یا به آن دسترسی ندارید.'} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link href="/orders" className="inline-flex items-center gap-2 text-sm font-bold text-slate-600 transition hover:text-slate-900"><ArrowRight size={17} /> بازگشت به سفارشات</Link>
        <span className="text-xs font-bold text-slate-500">شناسه: {order.id}</span>
      </div>
      <OrderDetail order={order} onUpdated={reload} />
    </div>
  );
}
