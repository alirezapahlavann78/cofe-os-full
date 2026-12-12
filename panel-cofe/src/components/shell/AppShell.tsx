'use client';
import type { CurrentUser, CafeMembership } from '@cafe/contracts/auth';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Coffee, Store, ChevronDown, LogOut, ArrowLeftRight } from 'lucide-react';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/client';
import { NAV_ITEMS } from '@/lib/navigation';

export function AppShell({
  children,
  user,
  cafe,
  role,
  logout,
}: {
  children: ReactNode;
  user: CurrentUser;
  cafe: CafeMembership;
  role: string;
  logout: () => Promise<void>;
}) {
  const pathname = usePathname();
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          mutations: { networkMode: 'always' },
          queries: {
            networkMode: 'always',
            staleTime: 0,
            refetchOnReconnect: true,
            retry: (attempt, error) => attempt < 1 && (!(error instanceof ApiError) || error.status >= 500),
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <div className="ops">
        <header className="ops-top">
          <div className="ops-wrap ops-nav">
            <Link href="/dashboard" className="ops-logo" dir="ltr">
              <i>
                <Coffee size={22} />
              </i>
              <strong>
                Cafe<span>OS</span>
              </strong>
            </Link>
            <nav aria-label="ناوبری اصلی">
              {NAV_ITEMS.map(({ href, icon: Icon, label }) => (
                <Link key={href} href={href} aria-current={pathname.startsWith(href) ? 'page' : undefined}>
                  <Icon size={18} />
                  {label}
                </Link>
              ))}
            </nav>
            <Link className="cafe-switch" href="/select-cafe" title="انتخاب کافه">
              <Store size={18} />
              <span>{cafe.cafeName}</span>
              <ChevronDown size={15} />
            </Link>
            <details
              className="ops-profile"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node))
                  event.currentTarget.open = false;
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') event.currentTarget.open = false;
              }}
            >
              <summary aria-label="حساب کاربری">
                <b>{user.name[0]}</b>
                <span>
                  {user.name}
                  <small>{role}</small>
                </span>
                <ChevronDown size={15} />
              </summary>
              <div className="surface">
                <strong>
                  {user.name} · {role}
                </strong>
                <small dir="ltr">{user.email}</small>
                <Link href="/select-cafe">
                  <ArrowLeftRight size={16} />
                  تغییر کافه
                </Link>
                <button onClick={logout}>
                  <LogOut size={16} />
                  خروج
                </button>
              </div>
            </details>
          </div>
        </header>
        <main className="ops-wrap ops-main">{children}</main>
      </div>
    </QueryClientProvider>
  );
}
