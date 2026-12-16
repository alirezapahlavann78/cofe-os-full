'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { CurrentUser, CafeMembership } from '@cafe/contracts/auth';
import { ChevronLeft, LoaderCircle, LogOut, Store } from 'lucide-react';
import { sessionApi, selectionKey, ApiError } from '@/lib/api/client';
import { AppShell } from '@/components/shell/AppShell';
import { AuthFrame } from './AuthFrame';

const Session = createContext<{ user: CurrentUser; logout: () => Promise<void> } | null>(null);
export function useCafeRole() {
  const session = useContext(Session);
  // Outside the gate (unit tests, error boundaries) report a read-only view instead of crashing.
  if (!session) return { manage: false, role: '', identity: '' };
  const cafe = session.user.memberships.find((m) => m.cafeId === sessionStorage.getItem(selectionKey));
  return {
    manage: cafe?.role === 'CAFE_OWNER' || cafe?.role === 'CAFE_MANAGER',
    role: cafe?.role ?? '',
    identity: session.user.id + ':' + cafe?.cafeId,
  };
}
export const roleNames = {
  CAFE_OWNER: 'مالک کافه',
  CAFE_MANAGER: 'مدیر کافه',
  CAFE_STAFF: 'کارمند کافه',
  BARISTA: 'باریستا',
};
export function CafePicker() {
  const { user, logout } = useContext(Session)!;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function select(m: CafeMembership) {
    setBusy(true);
    try {
      const current = await sessionApi.me(m.cafeId);
      if (current.cafeId !== m.cafeId || current.id !== user.id) throw new ApiError(403);
      sessionStorage.setItem(selectionKey, m.cafeId);
      router.replace('/dashboard');
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : 'خطا در انتخاب کافه');
    }
  }
  return (
    <AuthFrame>
      <h1>{user.memberships.length ? 'انتخاب کافه' : 'دسترسی به پنل ندارید'}</h1>
      <p>
        {user.memberships.length
          ? 'کافه‌ای را که می‌خواهید مدیریت کنید انتخاب کنید.'
          : 'عضویت فعالی برای شما پیدا نشد. با مدیر کافه تماس بگیرید.'}
      </p>
      <div className="mt-6 grid gap-3">
        {user.memberships.map((m) => (
          <button
            className="flex items-center gap-3 rounded-xl border bg-white p-4 text-right hover:border-orange-700"
            key={m.cafeId}
            disabled={busy}
            onClick={() => select(m)}
          >
            <Store size={20} />
            <span className="flex-1">
              {m.cafeName}
              <small className="block text-stone-500">{roleNames[m.role]}</small>
            </span>
            <ChevronLeft size={18} />
          </button>
        ))}
        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
        <button onClick={logout} className="flex items-center justify-center gap-2 p-3">
          <LogOut size={18} />
          خروج از حساب
        </button>
      </div>
    </AuthFrame>
  );
}
export function SessionGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const open = path.startsWith('/m/') || path === '/login' || path === '/register';
  const [session, setSession] = useState<{ path: string; user: CurrentUser; active?: CafeMembership }>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (open) {
      setSession(undefined);
      return;
    }
    let alive = true;
    function exit() {
      if (!alive) return;
      alive = false;
      setExpired(!!sessionStorage.getItem(selectionKey));
      sessionStorage.removeItem(selectionKey);
      setSession(undefined);
      router.replace('/login');
    }
    window.addEventListener('cafe:expired', exit);
    setError('');
    setSession(undefined);
    setExpired(false);
    void sessionApi
      .me()
      .then((user) => {
        if (!alive) return;
        const id = user.cafeId ?? sessionStorage.getItem(selectionKey);
        const active = user.memberships.find((m) => m.cafeId === id);
        if (path !== '/select-cafe' && !active) {
          router.replace('/select-cafe');
          return;
        }
        if (active) sessionStorage.setItem(selectionKey, active.cafeId);
        setSession({ path, user, active });
      })
      .catch((err) => {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 401) exit();
        else setError('بررسی حساب انجام نشد. اتصال خود را بررسی کنید.');
      });
    return () => {
      alive = false;
      window.removeEventListener('cafe:expired', exit);
    };
  }, [path, open, router, retry]);
  async function logout() {
    try {
      await sessionApi.logout();
      sessionStorage.removeItem(selectionKey);
      setSession(undefined);
      router.replace('/login');
    } catch {
      setError('خروج از حساب انجام نشد. دوباره تلاش کنید.');
    }
  }
  if (open)
    return (
      <>
        {expired && (
          <div role="alert" className="auth-error text-center">
            نشست شما پایان یافته است. دوباره وارد شوید.
          </div>
        )}
        {children}
      </>
    );
  if (error)
    return (
      <AuthFrame>
        <div role="alert" className="auth-error">
          {error}
        </div>
        <button className="auth-primary" onClick={() => setRetry((v) => v + 1)}>
          تلاش دوباره
        </button>
      </AuthFrame>
    );
  if (!session || session.path !== path)
    return (
      <div
        role="status"
        className="flex min-h-screen items-center justify-center gap-2 bg-[#fcfaf7] text-stone-600"
      >
        <LoaderCircle className="animate-spin" size={22} />
        در حال بررسی حساب…
      </div>
    );
  if (path.startsWith('/menu/') && !['CAFE_OWNER', 'CAFE_MANAGER'].includes(session.active?.role ?? '')) {
    return (
      <AuthFrame>
        <h1>ویرایش منو فقط برای مدیر یا مالک مجاز است.</h1>
        <button className="auth-primary" onClick={() => router.replace('/menu')}>
          نمایش منو
        </button>
      </AuthFrame>
    );
  }
  return (
    <Session.Provider value={{ user: session.user, logout }}>
      {path === '/select-cafe'
        ? children
        : session.active && (
            <AppShell
              key={`${session.user.id}:${session.active.cafeId}`}
              user={session.user}
              cafe={session.active}
              role={roleNames[session.active.role]}
              logout={logout}
            >
              {children}
            </AppShell>
          )}
    </Session.Provider>
  );
}
