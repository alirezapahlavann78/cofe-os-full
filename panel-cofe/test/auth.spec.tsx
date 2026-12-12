import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthForm } from '@/components/auth/AuthForm';
import { SessionGate, CafePicker } from '@/components/auth/SessionGate';
import { apiRequest, selectionKey } from '@/lib/api/client';
const router = vi.hoisted(() => ({ replace: vi.fn(), path: '/dashboard' }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => router.path }));
const user = {
  id: 'user',
  name: 'Test',
  memberships: [{ cafeId: 'a', cafeName: 'First', role: 'CAFE_OWNER' }],
  cafeId: 'a',
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const http = vi.fn();
vi.stubGlobal('fetch', http);
afterEach(() => {
  cleanup();
  http.mockReset();
  router.replace.mockClear();
  router.path = '/dashboard';
  sessionStorage.clear();
});
function submit() {
  fireEvent.change(screen.getByLabelText('ایمیل'), { target: { value: 'test@example.org' } });
  fireEvent.change(screen.getByLabelText('رمز عبور'), { target: { value: 'test-only' } });
  fireEvent.click(screen.getByText('ورود به پنل'));
}
it.each([true, false])(
  'rejects invalid login and registration before sending (signup %s)',
  async (signup) => {
    render(<AuthForm signup={signup} />);
    fireEvent.click(screen.getByText(signup ? 'ثبت‌نام و ساخت کافه' : 'ورود به پنل'));
    await screen.findByText('ایمیل معتبر وارد کنید.');
    if (signup) expect(screen.getByText('نام کافه را وارد کنید.')).toBeTruthy();
    expect(http).not.toHaveBeenCalled();
  },
);
it('shows a Persian error on login failure without refreshing', async () => {
  http.mockResolvedValueOnce(reply({}, 401));
  render(<AuthForm />);
  submit();
  await screen.findByText('ایمیل یا رمز عبور درست نیست.');
  expect(http).toHaveBeenCalledTimes(1);
});
it('opens dashboard for one membership', async () => {
  http.mockResolvedValueOnce(reply({ user }));
  render(<AuthForm />);
  submit();
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
  expect(http.mock.calls[0][1].credentials).toBe('include');
});
it('does not mount protected content on session expiry', async () => {
  http.mockResolvedValue(reply({}, 401));
  render(<SessionGate>private</SessionGate>);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
  expect(screen.queryByText('private')).toBeNull();
});
it('retries concurrent requests after a single rotation', async () => {
  http
    .mockResolvedValueOnce(reply({}, 401))
    .mockResolvedValueOnce(reply({}, 401))
    .mockResolvedValueOnce(reply({ user }))
    .mockImplementation(() => Promise.resolve(reply(user)));
  await Promise.all([apiRequest('/orders'), apiRequest('/orders')]);
  expect(http.mock.calls.filter(([url]) => url.endsWith('/refresh'))).toHaveLength(1);
});
it('does not trust a stale selection and verifies the selected cafe', async () => {
  router.path = '/select-cafe';
  sessionStorage.setItem(selectionKey, 'old');
  http
    .mockResolvedValueOnce(
      reply({
        ...user,
        cafeId: null,
        memberships: [...user.memberships, { cafeId: 'b', cafeName: 'Second', role: 'BARISTA' }],
      }),
    )
    .mockResolvedValueOnce(reply(user));
  render(
    <SessionGate>
      <CafePicker />
    </SessionGate>,
  );
  fireEvent.click(await screen.findByText('First'));
  await waitFor(() => expect(sessionStorage.getItem(selectionKey)).toBe('a'));
  expect(http.mock.calls[1][1].headers.get('X-Cafe-Id')).toBe('a');
});
it('renders only after verification and clears selection on logout', async () => {
  http.mockResolvedValueOnce(reply(user)).mockResolvedValueOnce(reply({ ok: true }));
  render(<SessionGate>private</SessionGate>);
  await screen.findByText('private');
  fireEvent.click(screen.getByText('خروج'));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
  expect(sessionStorage.getItem(selectionKey)).toBeNull();
});
it('registers a cafe and continues to the protected dashboard', async () => {
  http.mockResolvedValueOnce(reply({ user }, 201));
  render(<AuthForm signup />);
  for (const [label, value] of [
    ['نام و نام خانوادگی', 'نام تست'],
    ['نام کافه', 'کافه تست'],
    ['ایمیل', 'new@example.org'],
    ['رمز عبور', 'test-only'],
  ]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByText('ثبت‌نام و ساخت کافه'));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
  expect(http.mock.calls[0][0]).toBe('/api/v1/auth/register');
});
