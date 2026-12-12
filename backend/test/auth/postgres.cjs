// Opt-in against an already migrated, disposable loopback database and local API only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');

const url = new URL(process.env.DATABASE_URL);
assert.ok(
  process.env.NODE_ENV === 'test' &&
    url.hostname === '127.0.0.1' &&
    url.pathname === '/cafe_test' &&
    !url.search,
  'Requires isolated loopback cafe_test',
);
const base = 'http://127.0.0.1:4100/api/v1';
const credentials = () => ({
  email: `${randomUUID()}@example.org`,
  password: randomUUID(),
  name: 'Integration test',
});
async function call(
  path,
  status,
  { accessToken, body, method = body ? 'POST' : 'GET', cafeId, headers = {} } = {},
) {
  const response = await fetch(base + path, {
    method,
    redirect: 'error',
    body: JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(cafeId ? { 'X-Cafe-Id': cafeId } : {}),
      ...headers,
    },
  });
  assert.equal(response.status, status, `${method} ${path}: ${response.status}`);
  return response.json();
}
test('PostgreSQL: register, normalize, rotate, revoke and logout', async () => {
  const input = credentials();
  const registered = await call('/auth/register', 201, { body: input });
  await call('/auth/register', 409, { body: { ...input, email: input.email.toUpperCase() } });
  await call('/auth/login', 401, { body: { ...input, name: undefined, password: randomUUID() } });
  const user = await call('/auth/me', 200, registered);
  assert.ok(!('passwordHash' in user) && !('sessionId' in user));
  await call('/orders', 403, registered);
  const refresh = (session, status) =>
    call('/auth/refresh', status, { body: { refreshToken: session.refreshToken } });
  const next = await refresh(registered, 200);
  await call('/auth/me', 200, next);
  await refresh(registered, 401);
  await refresh(next, 401);
  await call('/auth/me', 401, next);
  const other = await call('/auth/login', 200, {
    body: { email: input.email.toUpperCase(), password: input.password },
  });
  await call('/auth/logout', 200, { body: { refreshToken: other.refreshToken } });
  await call('/auth/me', 401, other);
  await refresh(other, 401);
});
test('PostgreSQL: real guard chain, order ownership, selected role and inactive membership', async () => {
  const db = new PrismaClient();
  try {
    const owner = (cafeName) => call('/auth/register', 201, { body: { ...credentials(), cafeName } });
    const a = await owner('Cafe A'),
      b = await owner('Cafe B');
    const cafeId = b.user.cafeId;
    const product = await db.product.create({
      data: { cafeId, name: 'Test', basePrice: 10, category: 'Coffee' },
    });
    const body = {
      cafeId,
      items: [{ productId: product.id, quantity: 1 }],
      discount: '0',
      deliveryFee: '0',
      currency: 'USD',
      paymentMethod: 'CASH',
      estimatedPreparationTime: 1,
    };
    const order = await call('/orders', 201, { ...b, body });
    const path = `/orders/${order.id}`;
    const patch = { method: 'PATCH', body: { status: 'CONFIRMED' } };
    await call('/orders', 403, { ...a, cafeId });
    await call('/orders', 403, { ...a, body });
    await call('/orders', 400, { ...a, body: { ...body, cafeId: a.user.cafeId } });
    await call(path, 404, a);
    await call(path + '/status', 404, { ...a, ...patch });
    assert.equal((await call(path, 200, b)).status, 'PENDING');
    const membership = await db.cafeMembership.create({
      data: { cafeId, userId: a.user.id, role: 'CAFE_STAFF' },
    });
    await call('/orders', 403, a);
    await call(path, 200, { ...a, cafeId });
    await call(path + '/status', 403, { ...a, cafeId, ...patch });
    await db.cafeMembership.update({ where: { id: membership.id }, data: { isActive: false } });
    await call(path, 403, { ...a, cafeId });
    await call(path + '/status', 200, { ...b, ...patch });
    await db.user.update({ where: { id: b.user.id }, data: { isActive: false } });
    await call('/auth/me', 401, b);
  } finally {
    await db.$disconnect();
  }
});
test('PostgreSQL: bearer logout and browser cookie boundary', async () => {
  const session = await call('/auth/register', 201, { body: credentials() });
  await call('/auth/logout', 200, { ...session, body: {} });
  await call('/auth/me', 401, session);
  const headers = { Origin: 'http://localhost:3000' };
  await call('/auth/login', 403, { body: {}, headers });
  const result = await fetch(base + '/auth/register', {
    method: 'POST',
    body: JSON.stringify(credentials()),
    headers: { ...headers, 'X-Cafe-Client': 'web', 'Content-Type': 'application/json' },
  });
  assert.equal(result.status, 201);
  assert.deepEqual(Object.keys(await result.json()), ['user']);
  const cookies = result.headers.getSetCookie();
  assert.ok(
    cookies.length === 2 &&
      cookies.every((value) => value.includes('HttpOnly') && value.includes('SameSite=Lax')),
  );
});
