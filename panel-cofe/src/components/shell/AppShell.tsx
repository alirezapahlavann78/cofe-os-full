'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  Coffee,
  Menu,
  Settings,
  Users,
} from 'lucide-react';
import { NAV_ITEMS } from '@/lib/navigation';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <aside className="fixed inset-y-0 right-0 z-40 w-72 border-l border-slate-200 bg-white shadow-xl shadow-slate-900/5 transition-transform lg:translate-x-0 rtl:translate-x-0">
        <div className="flex h-full flex-col">
          <div className="flex h-20 items-center gap-3 border-b border-slate-100 px-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-lg shadow-amber-500/30">
              <Coffee size={22} strokeWidth={2.4} />
            </div>
            <div>
              <div className="text-base font-black leading-5">پنل کافه</div>
              <div className="mt-0.5 text-xs text-slate-500">مدیریت هوشمند سفارشات</div>
            </div>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto px-4 py-5" aria-label="ناوبری اصلی">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || (item.exact !== false && pathname.startsWith(item.href));
              const content = (
                <>
                  <Icon size={19} strokeWidth={active ? 2.3 : 1.9} />
                  <span className="flex-1 text-right">{item.label}</span>
                  {active && <span className="h-2 w-2 rounded-full bg-amber-500" />}
                </>
              );

              if (!item.enabled) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled
                    className="flex w-full cursor-not-allowed items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-400"
                  >
                    {content}
                  </button>
                );
              }

              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition-all duration-200 ${
                    active
                      ? 'bg-amber-50 text-amber-800 shadow-sm ring-1 ring-amber-100'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  {content}
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-slate-100 p-4">
            <button
              type="button"
              className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-right text-sm font-semibold text-slate-700 transition hover:border-amber-200 hover:bg-amber-50/60"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <Users size={18} />
              </span>
              <span className="flex min-w-0 flex-1">
                <span className="block truncate">کافه رُست</span>
                <span className="mt-0.5 block text-xs font-medium text-slate-500">شعبه مرکزی</span>
              </span>
              <ChevronDown size={16} className="text-slate-400" />
            </button>
          </div>
        </div>
      </aside>

      {menuOpen && <button type="button" className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm lg:hidden" onClick={() => setMenuOpen(false)} aria-label="بستن منو" />}

      <div className="lg:pr-72">
        <header className="sticky top-0 z-20 flex h-20 items-center justify-between border-b border-slate-200/90 bg-white/90 px-5 backdrop-blur-lg sm:px-7">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label="باز کردن منو"
            >
              <Menu size={20} />
            </button>
            <div className="hidden sm:block">
              <p className="text-sm font-bold text-slate-900">امروز،شنبه ۲۸ شهریور</p>
              <p className="mt-0.5 text-xs text-slate-500">به پنل مدیریت خوش آمدید</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <button type="button" className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50" aria-label="اعلان‌ها">
              <span className="absolute left-2.5 top-2.5 h-2 w-2 rounded-full border-2 border-white bg-red-500" />
              <BarChart3 size={18} />
            </button>
            <button type="button" className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50" aria-label="تنظیمات">
              <Settings size={18} />
            </button>
            <div className="flex items-center gap-3 border-l border-slate-200 pr-2 sm:pr-4">
              <div className="hidden text-right sm:block">
                <div className="text-sm font-bold">علی احمدی</div>
                <div className="text-xs text-slate-500">مدیر کافه</div>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white">ع</div>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1600px] p-5 sm:p-7">{children}</main>
      </div>
    </div>
  );
}
