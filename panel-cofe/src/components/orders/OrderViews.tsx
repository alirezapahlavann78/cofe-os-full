import Link from 'next/link';
import { useState } from 'react';
import { CircleAlert, ChevronLeft, ChevronRight, SearchX, Truck } from 'lucide-react';
import { formatDateFa, formatTimeFa } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';
import { getValidTransitions, STATUS_CONFIG, type OrderAction, type OrderStatus } from '@/lib/status';
import type { OrderListFilters, OrderListVm, OrderMetaVm, PaymentMethod } from '@/types/frontend';
import { PAYMENT_METHOD_LABELS } from '@/types/frontend';
import { changeOrderStatus } from '@/hooks/orders/useOrders';

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const config = STATUS_CONFIG[status];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold" style={{ color: config.color, backgroundColor: config.bg, borderColor: config.border }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: config.color }} />
      {config.label}
    </span>
  );
}

export function PaymentBadge({ method }: { method: PaymentMethod }) {
  return <span className="inline-flex rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">{PAYMENT_METHOD_LABELS[method]}</span>;
}

export function OrderFilters({ filters, onChange, onReset }: { filters: OrderListFilters; onChange: (filters: OrderListFilters) => void; onReset: () => void }) {
  const update = (patch: Partial<OrderListFilters>) => onChange({ ...filters, ...patch, page: 1 });

  return (
    <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-2 xl:grid-cols-4">
      <label className="flex flex-col gap-2 text-xs font-semibold text-slate-600">
        <span>جستجو</span>
        <div className="relative">
          <SearchX className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={filters.search ?? ''} onChange={(event) => update({ search: event.target.value })} placeholder="شماره سفارش، نام مشتری..." className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pr-9 pl-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-amber-400 focus:bg-white" />
        </div>
      </label>
      <label className="flex flex-col gap-2 text-xs font-semibold text-slate-600">
        <span>وضعیت</span>
        <select value={filters.status ?? 'ALL'} onChange={(event) => update({ status: event.target.value as OrderListFilters['status'] })} className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition focus:border-amber-400 focus:bg-white">
          <option value="ALL">همه وضعیت‌ها</option>
          {['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REJECTED'].map((status) => <option key={status} value={status}>{STATUS_CONFIG[status as OrderStatus].label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-2 text-xs font-semibold text-slate-600">
        <span>روش پرداخت</span>
        <select value={filters.paymentMethod ?? 'ALL'} onChange={(event) => update({ paymentMethod: event.target.value as OrderListFilters['paymentMethod'] })} className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition focus:border-amber-400 focus:bg-white">
          <option value="ALL">همه روش‌ها</option>
          {(['ONLINE', 'CASH', 'WALLET', 'SNAPPAY', 'TARA', 'OTHER'] as PaymentMethod[]).map((method) => <option key={method} value={method}>{PAYMENT_METHOD_LABELS[method]}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-2 text-xs font-semibold text-slate-600">
        <span>نوع ارسال</span>
        <select value={filters.isDelivery === null || filters.isDelivery === undefined ? '' : String(filters.isDelivery)} onChange={(event) => update({ isDelivery: event.target.value === '' ? null : event.target.value === 'true' })} className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition focus:border-amber-400 focus:bg-white">
          <option value="">همه سفارشات</option>
          <option value="true">ارسال به بیرون</option>
          <option value="false">مصرف در کافه</option>
        </select>
      </label>
      <label className="flex flex-col gap-2 text-xs font-semibold text-slate-600">
        <span>از تاریخ</span>
        <input type="date" value={filters.dateFrom ?? ''} onChange={(event) => update({ dateFrom: event.target.value || undefined })} className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition focus:border-amber-400 focus:bg-white" />
      </label>
      <label className="flex flex-col gap-2 text-xs font-semibold text-slate-600">
        <span>تا تاریخ</span>
        <input type="date" value={filters.dateTo ?? ''} onChange={(event) => update({ dateTo: event.target.value || undefined })} className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition focus:border-amber-400 focus:bg-white" />
      </label>
      <label className="flex flex-col gap-2 text-xs font-semibold text-slate-600">
        <span>حداقل مبلغ</span>
        <input type="number" min="0" value={filters.amountMin ?? ''} onChange={(event) => update({ amountMin: event.target.value || undefined })} placeholder="۰ تومان" className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-amber-400 focus:bg-white" />
      </label>
      <div className="flex items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-2 text-xs font-semibold text-slate-600">
          <span>حداکثر مبلغ</span>
          <input type="number" min="0" value={filters.amountMax ?? ''} onChange={(event) => update({ amountMax: event.target.value || undefined })} placeholder="نامحدود" className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-amber-400 focus:bg-white" />
        </label>
        <button type="button" onClick={onReset} className="h-10 shrink-0 rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-600 transition hover:bg-slate-50">پاک کردن</button>
      </div>
    </div>
  );
}

export function OrderTable({ orders, compact = false }: { orders: OrderListVm[]; compact?: boolean }) {
  if (!orders.length) {
    return <EmptyState title="سفارشی پیدا نشد" description="با تغییر فیلترها یا ثبت سفارش جدید، نتایج اینجا نمایش داده می‌شوند." />;
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="border-b border-slate-100 bg-slate-50 text-right text-xs font-bold text-slate-500">
            <tr>
              <th className="px-5 py-4">سفارش</th>
              <th className="px-5 py-4">مشتری</th>
              <th className="px-5 py-4">وضعیت</th>
              <th className="px-5 py-4">پرداخت</th>
              <th className="px-5 py-4 text-left">مبلغ</th>
              {!compact && <th className="px-5 py-4 text-left">زمان ثبت</th>}
              {!compact && <th className="px-5 py-4 text-left">عملیات</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {orders.map((order) => (
              <tr key={order.id} className="transition-colors hover:bg-amber-50/30">
                <td className="px-5 py-4">
                  <div className="font-bold text-slate-900">{order.orderNumber ?? order.id}</div>
                  <div className="mt-1 text-xs text-slate-500">{order.items.length} قلم کالا</div>
                </td>
                <td className="px-5 py-4">
                  <div className="font-semibold text-slate-800">{order.customer?.name ?? 'مشتری'}</div>
                  {order.customer?.email && <div className="mt-1 truncate max-w-[180px] text-xs text-slate-500">{order.customer.email}</div>}
                </td>
                <td className="px-5 py-4"><OrderStatusBadge status={order.status} /></td>
                <td className="px-5 py-4"><PaymentBadge method={order.paymentMethod} /></td>
                <td className="px-5 py-4 text-left">
                  <div className="font-black text-slate-900">{formatMoney(order.total)}</div>
                  <div className="mt-1 text-xs text-slate-500">{order.currency}</div>
                </td>
                {!compact && <td className="px-5 py-4 text-left"><div className="text-xs text-slate-600">{formatDateFa(order.createdAt)}</div><div className="mt-0.5 text-xs text-slate-400">{formatTimeFa(order.createdAt)}</div></td>}
                {!compact && <td className="px-5 py-4 text-left"><Link href={`/orders/${order.id}`} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold text-amber-700 hover:bg-amber-100">مشاهده <ChevronLeft size={14} /></Link></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function OrderPagination({ meta, onPage }: { meta: OrderMetaVm; onPage: (page: number) => void }) {
  if (meta.totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-4 border-t border-slate-100 px-5 py-4 text-sm text-slate-600">
      <span>صفحه {meta.page} از {meta.totalPages} · {meta.total} سفارش</span>
      <div className="flex items-center gap-2">
        <button type="button" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition enabled:hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight size={17} /></button>
        <span className="min-w-10 text-center font-bold">{meta.page}</span>
        <button type="button" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition enabled:hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft size={17} /></button>
      </div>
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 text-center"><div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600"><CircleAlert size={25} /></div><h3 className="mt-4 text-base font-black text-slate-800">{title}</h3><p className="mt-2 max-w-md text-sm leading-7 text-slate-500">{description}</p></div>;
}

export function OrderDetail({ order, onUpdated }: { order: import('@/types/frontend').OrderDetailVm; onUpdated: () => void }) {
  const [selectedAction, setSelectedAction] = useState<OrderAction | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const actions = getValidTransitions(order.status);
  const selected = selectedAction ? actions.find((item) => item.action === selectedAction) : null;

  const submitAction = async () => {
    if (!selected) return;
    setBusy(true);
    setMessage(null);
    try {
      await changeOrderStatus(order.id, { status: selected.to, ...(selectedAction === 'REJECT' ? { rejectionReason: reason.trim() } : {}) });
      setMessage('وضعیت سفارش با موفقیت ثبت شد');
      setSelectedAction(null);
      setReason('');
      await onUpdated();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'ثبت وضعیت با خطا مواجه شد');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-amber-700">سفارش {order.orderNumber ?? order.id}</div>
              <h1 className="mt-1 text-2xl font-black text-slate-900">جزئیات سفارش</h1>
              <p className="mt-2 text-sm text-slate-500">ثبت‌شده در {formatDateFa(order.createdAt)} ساعت {formatTimeFa(order.createdAt)}</p>
            </div>
            <OrderStatusBadge status={order.status} />
          </div>

          <div className="mt-8">
            <h2 className="text-sm font-black text-slate-800">مراحل سفارش</h2>
            <div className="mt-5 grid grid-cols-7 gap-2 text-center text-[10px] font-bold text-slate-500 sm:gap-3">
              {(['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED'] as OrderStatus[]).map((status, index) => {
                const current = order.status === status;
                const passed = order.status === status || (['CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'COMPLETED'].indexOf(order.status) > index);
                return <div key={status} className="flex flex-col items-center gap-2"><div className={`h-2.5 w-2.5 rounded-full ${current ? 'bg-amber-500 ring-4 ring-amber-100' : passed ? 'bg-emerald-500' : 'bg-slate-200'}`} /><span className={current ? 'text-amber-700' : passed ? 'text-emerald-700' : ''}>{STATUS_CONFIG[status].label}</span></div>;
              })}
            </div>
          </div>

          <div className="mt-8 overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="bg-slate-50 text-right text-xs font-bold text-slate-500"><tr><th className="rounded-r-xl px-4 py-3">کالا</th><th className="px-4 py-3 text-left">تعداد</th><th className="px-4 py-3 text-left">قیمت واحد</th><th className="rounded-l-xl px-4 py-3 text-left">جمع</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {order.items.map((item) => <tr key={item.id}><td className="px-4 py-4 font-semibold text-slate-800">{item.productNameSnapshot}</td><td className="px-4 py-4 text-left text-slate-600">{item.quantity}</td><td className="px-4 py-4 text-left text-slate-600">{formatMoney(item.unitPriceSnapshot)}</td><td className="px-4 py-4 text-left font-black text-slate-900">{formatMoney(item.subtotal)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-black text-slate-800">مشتری</h2>
            <div className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-4"><span className="text-slate-500">نام مشتری</span><strong className="text-slate-800">{order.customer?.name ?? '—'}</strong></div><div className="flex justify-between gap-4"><span className="text-slate-500">ایمیل</span><strong className="truncate text-slate-800">{order.customer?.email ?? '—'}</strong></div><div className="flex justify-between gap-4"><span className="text-slate-500">نوع سفارش</span><strong className="text-slate-800">{order.isDelivery ? 'ارسال به بیرون' : 'مصرف در کافه'}</strong></div></div>
            {order.customerNote && <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-600"><span className="font-bold text-slate-800">یادداشت مشتری:</span><br />{order.customerNote}</div>}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-black text-slate-800">پرداخت و جمع‌بندی</h2>
            <div className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-4"><span className="text-slate-500">روش پرداخت</span><PaymentBadge method={order.paymentMethod} /></div><div className="flex justify-between gap-4"><span className="text-slate-500">جمع کالاها</span><strong>{formatMoney(order.subtotal)}</strong></div><div className="flex justify-between gap-4"><span className="text-slate-500">تخفیف</span><strong>{formatMoney(order.discount)}</strong></div><div className="flex justify-between gap-4"><span className="text-slate-500">هزینه ارسال</span><strong>{formatMoney(order.deliveryFee)}</strong></div><div className="flex justify-between gap-4 border-t border-slate-100 pt-3"><span className="font-black text-slate-800">مبلغ نهایی</span><strong className="font-black text-amber-700">{formatMoney(order.total)}</strong></div></div>
          </div>
          {order.isDelivery && <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center gap-3 text-slate-700"><Truck size={20} className="text-amber-600" /><div><div className="text-sm font-black">ارسال سفارش</div><div className="mt-1 text-xs text-slate-500">پیگیری: {order.trackingNumber ?? 'ثبت نشده'}</div></div></div></div>}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-black text-slate-800">اقدام بعدی</h2><p className="mt-1 text-xs text-slate-500">انتقال به وضعیت بعدی طبق گردش کار کافه</p></div>{message && <span className={`text-xs font-bold ${message.startsWith('خطا') || message.includes('failed') ? 'text-red-600' : 'text-emerald-600'}`}>{message}</span>}</div>
        {actions.length > 0 && <div className="mt-5 flex flex-wrap gap-2">{actions.map((action) => <button key={action.action} type="button" disabled={busy} onClick={() => { setSelectedAction(action.action); setMessage(null); }} className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${action.action === 'CANCEL' || action.action === 'REJECT' ? 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100' : 'bg-slate-900 text-white hover:bg-slate-800'}`}>{action.label}</button>)}</div>}
        {selectedAction === 'REJECT' && <div className="mt-5"><label className="mb-2 block text-xs font-bold text-slate-600">دلیل رد سفارش</label><textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm outline-none transition focus:border-amber-400 focus:bg-white" placeholder="دلیل را با دقت وارد کنید..." /><button type="button" disabled={busy || reason.trim().length < 3} onClick={submitAction} className="mt-3 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">ثبت رد سفارش</button></div>}
        {selectedAction && selectedAction !== 'REJECT' && <button type="button" disabled={busy} onClick={submitAction} className="mt-5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'در حال ثبت...' : `ثبت: ${selected?.label}`}</button>}
        {actions.length === 0 && <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">این سفارش به وضعیت پایانی رسیده و اقدام جدیدی برای آن وجود ندارد.</p>}
      </div>
    </div>
  );
}
