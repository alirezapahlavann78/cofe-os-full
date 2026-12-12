export class ApiError extends Error {
  public readonly status: number;
  public readonly body?: unknown;

  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

const DEFAULT_TIMEOUT_MS = 8000;

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const base = process.env.NEXT_PUBLIC_API_BASE ?? '';
  const url = `${base}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') ?? '';
    let body: unknown;
    if (contentType.includes('application/json')) {
      body = await res.json().catch(() => undefined);
    }

    if (!res.ok) {
      const detail = typeof body === 'object' && body !== null && 'message' in body ? String((body as { message: unknown }).message) : res.statusText;
      throw new ApiError(detail || `Request failed (${res.status})`, res.status, body);
    }

    return (body ?? (await res.json())) as T;
  } catch (err: unknown) {
    if (err instanceof ApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError('درخواست به دلیل اتمام زمان انتظار لغو شد', 408);
    }
    throw new ApiError('اتصال به سرور برقرار نشد', 0, err);
  } finally {
    clearTimeout(timer);
  }
}
