'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Clock3, ShoppingBasket, TrendingUp, UsersRound } from 'lucide-react';
import { ordersRepository } from '@/lib/orders/client';
import { formatMoney } from '@/lib/money';
import type { OrderListResultVm } from '@/types/frontend';
import { OrderTable } from '@/components/orders/OrderViews';

export default function DashboardPage() {
  const [result, setResult] = useState<OrderListResultVm | null>(null);
  const [failed,setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void ordersRepository.list({ page: 1, limit: 8 }).then((data) => {
      if (active) setResult(data);
    }).catch(()=>{if(active)setFailed(true);}).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const stats = useMemo(() => {
    const orders = result?.data ?? [];
    const revenue = orders.reduce((sum, order) => sum + Number(order.total || 0), 0);
    const pending = orders.filter((order) => ['PENDING', 'CONFIRMED', 'PREPARING', 'READY'].includes(order.status)).length;
    return { revenue, pending, total: result?.meta.total ?? 0 };
  }, [result]);

  if(failed)return <p role="alert">دریافت سفارشات انجام نشد. لطفاً دوباره تلاش کنید.</p>;
  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-bold text-amber-700">نمای کلی</p><h1 className="mt-1 text-2xl font-black text-slate-900 sm:text-3xl">داشبورد مدیریت</h1><p className="mt-2 text-sm text-slate-500">عملکرد امروز کافه و تازه‌ترین سفارشات را اینجا دنبال کنید.</p></div>
        <Link href="/orders" className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800">مشاهده همه سفارشات <ArrowUpRight size={16} /></Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardStat icon={TrendingUp} label="درآمد سفارشات اخیر" value={formatMoney(String(stats.revenue))} hint={`${stats.total} سفارش ثبت‌شده`} tone="amber" />
        <DashboardStat icon={ShoppingBasket} label="سفارشات فعال" value={String(stats.pending)} hint="نیازمند پیگیری" tone="blue" />
        <DashboardStat icon={UsersRound} label="مشتریان امروز" value={String(new Set(result?.data.map((order) => order.customer?.id).filter(Boolean)).size)} hint="مشتریان یکتا" tone="violet" />
        <DashboardStat icon={Clock3} label="میانگین آماده‌سازی" value="۱۸ دقیقه" hint="بر اساس سفارشات اخیر" tone="emerald" />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6"><div><h2 className="text-base font-black text-slate-900">تازه‌ترین سفارشات</h2><p className="mt-1 text-xs text-slate-500">آخرین سفارشات ثبت‌شده در کافه</p></div><Link href="/orders" className="text-sm font-bold text-amber-700 hover:text-amber-800">مشاهده همه</Link></div>
        {loading ? <div className="grid place-items-center py-20 text-sm text-slate-500">در حال دریافت سفارشات...</div> : <OrderTable orders={result?.data ?? []} compact />}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-2"><div className="flex items-center justify-between"><div><h2 className="text-base font-black text-slate-900">وضعیت سفارشات</h2><p className="mt-1 text-xs text-slate-500">توزیع سفارشات بر اساس وضعیت</p></div></div><div className="mt-6 space-y-4">{(['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'COMPLETED'] as const).map((status) => { const count = result?.data.filter((order) => order.status === status).length ?? 0; const percentage = result?.data.length ? Math.round((count / result.data.length) * 100) : 0; return <div key={status}><div className="mb-2 flex justify-between text-xs font-bold text-slate-600"><span>{status}</span><span>{count} سفارش · {percentage}%</span></div><div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-500" style={{ width: `${percentage}%` }} /></div></div>; })}</div></div>
        <div className="rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-900 to-slate-800 p-5 text-white shadow-sm"><div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-amber-300"><ShoppingBasket size={20} /></div><h2 className="mt-5 text-lg font-black">فروش امروز رو به رشد است</h2><p className="mt-2 text-sm leading-7 text-slate-300">با پیگیری سریع سفارشات در حال آماده‌سازی، تجربه مشتری را بهتر و زمان تحویل را کوتاه‌تر کنید.</p><div className="mt-8 rounded-xl bg-white/10 p-4"><div className="text-xs text-slate-300">سفارشات آماده تحویل</div><div className="mt-1 text-2xl font-black text-amber-300">{result?.data.filter((order) => order.status === 'READY').length ?? 0}</div></div><Link href="/orders" className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-white"><span>رفتن به سفارشات</span><ArrowUpRight size={16} /></Link></div>
      </div>
    </div>
  );
}

function DashboardStat({ icon: Icon, label, value, hint, tone }: { icon: React.ElementType; label: string; value: string; hint: string; tone: 'amber' | 'blue' | 'violet' | 'emerald' }) {
  const tones = { amber: 'bg-amber-50 text-amber-600', blue: 'bg-blue-50 text-blue-600', violet: 'bg-violet-50 text-violet-600', emerald: 'bg-emerald-50 text-emerald-600' };
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start justify-between"><span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tones[tone]}`}><Icon size={20} /></span><span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700">+۱۲٪</span></div><div className="mt-5"><div className="text-xs font-bold text-slate-500">{label}</div><div className="mt-1 text-2xl font-black text-slate-900">{value}</div><div className="mt-1 text-xs text-slate-400">{hint}</div></div></div>;
}
