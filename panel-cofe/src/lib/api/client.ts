import type {
  CurrentUser,
  LoginRequest,
  RegisterRequest,
  SessionResponse,
  LogoutResponse,
} from '@cafe/contracts/auth';

const auth = '/api/v1/auth';
export const selectionKey = 'cafe.active';
const messages: Record<number, string> = {
  0: 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.',
  400: 'اطلاعات واردشده معتبر نیست.',
  401: 'ایمیل یا رمز عبور درست نیست.',
  403: 'به این بخش دسترسی ندارید.',
  404: 'مورد درخواستی پیدا نشد.',
  408: 'زمان درخواست به پایان رسید. دوباره تلاش کنید.',
  409: 'این ایمیل قبلاً ثبت شده است.',
  429: 'لطفاً کمی بعد دوباره تلاش کنید.',
};
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body?: unknown,
  ) {
    super(messages[status] ?? 'درخواست انجام نشد. دوباره تلاش کنید.');
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Cafe-Client', 'web');
  if (init.body) headers.set('Content-Type', 'application/json');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE ?? ''}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => undefined);
      throw new ApiError(res.status, body);
    }
    return (await res.json()) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(controller.signal.aborted ? 408 : 0);
  } finally {
    clearTimeout(timer);
  }
}
let refreshing: Promise<void> | undefined;
function renew() {
  if (!refreshing) {
    const rotate = async () => {
      await request<SessionResponse>(`${auth}/refresh`, { method: 'POST', body: '{}' });
    };
    // Serialize rotating cookies across tabs as well as concurrent requests in this tab.
    const work = navigator.locks ? navigator.locks.request('cafe-refresh', rotate) : rotate();
    refreshing = work
      .then(() => {})
      .finally(() => {
        refreshing = undefined;
      });
  }
  return refreshing;
}
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const cafe = sessionStorage.getItem(selectionKey);
  if (cafe && !path.startsWith(auth + '/')) headers.set('X-Cafe-Id', cafe);
  const send = () => request<T>(path, { ...init, headers });
  try {
    return await send();
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err;
    try {
      await renew();
      return await send();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) window.dispatchEvent(new Event('cafe:expired'));
      throw error;
    }
  }
}
/** Raw-text request for CSV export endpoints (same auth headers as apiRequest). */
export async function apiText(path: string, init: RequestInit = {}): Promise<string> {
  const headers = new Headers(init.headers);
  const cafe = sessionStorage.getItem(selectionKey);
  if (cafe) headers.set('X-Cafe-Id', cafe);
  headers.set('X-Cafe-Client', 'web');
  const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE ?? ''}${path}`, {
    ...init,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    const body = await res.json().catch(() => undefined);
    throw new ApiError(res.status, body);
  }
  return res.text();
}

export const sessionApi = {
  me: (cafeId?: string) =>
    apiRequest<CurrentUser>(`${auth}/me`, { headers: cafeId ? { 'X-Cafe-Id': cafeId } : {} }),
  login: (data: LoginRequest) =>
    request<SessionResponse>(`${auth}/login`, { method: 'POST', body: JSON.stringify(data) }),
  register: (data: RegisterRequest) =>
    request<SessionResponse>(`${auth}/register`, { method: 'POST', body: JSON.stringify(data) }),
  logout: () => request<LogoutResponse>(`${auth}/logout`, { method: 'POST', body: '{}' }),
};
