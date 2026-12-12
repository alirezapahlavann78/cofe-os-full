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

test('Operations: isolated summary, literal search, dates, pages, stale and concurrent writes', async () => {
  const db = new PrismaClient();
  try {
    const register = (cafeName) => call('/auth/register', 201, { body: { ...credentials(), cafeName } });
    const a = await register('Operations A'),
      b = await register('Operations B');
    const cafeId = a.user.cafeId;
    const p = await db.product.create({
      data: { cafeId, name: 'Coffee 10%', basePrice: '2.35', category: 'coffee' },
    });
    const create = () =>
      call('/orders', 201, {
        ...a,
        body: {
          cafeId,
          items: [{ productId: p.id, quantity: 2 }],
          discount: '0',
          deliveryFee: '0',
          currency: 'USD',
          paymentMethod: 'CASH',
          estimatedPreparationTime: 8,
        },
      });
    const first = await create();
    const second = await create();
    const old = await create();
    await db.order.update({ where: { id: old.id }, data: { createdAt: new Date('2024-01-01T20:30:00Z') } });
    assert.equal(first.total, '4.7');
    const summary = await call('/dashboard/summary', 200, a);
    assert.equal(summary.today, 2);
    assert.equal(summary.queue.PENDING, 3);
    assert.equal(summary.overdue, 1);
    assert.equal(
      summary.hourly.reduce((x, y) => x + y),
      2,
    );
    assert.equal((await call('/dashboard/summary', 200, b)).today, 0);
    await call('/dashboard/summary', 403, { ...b, cafeId });
    const list = async (query) => call('/orders?' + query, 200, a);
    assert.equal((await list('search=10%25&paymentMethod=CASH')).meta.total, 3);
    assert.equal((await list('search=_')).meta.total, 0);
    assert.equal((await list('search=' + second.id)).data[0].id, second.id);
    assert.equal((await list('sort=oldest&page=2&limit=1')).data[0].id, first.id);
    assert.equal((await list('dateFrom=2024-01-02&dateTo=2024-01-02')).data[0].id, old.id);
    assert.equal((await call('/orders?search=' + first.id, 200, b)).meta.total, 0);
    await call('/orders?limit=101', 400, a);
    await call('/orders?dateFrom=2025-02-30', 400, a);
    const path = '/orders/' + first.id;
    const confirm = () =>
      fetch(base + path + '/status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.accessToken}` },
        body: JSON.stringify({ status: 'CONFIRMED', expectedStatus: 'PENDING' }),
      }).then((r) => r.status);
    assert.deepEqual((await Promise.all([confirm(), confirm()])).sort(), [200, 409]);
    assert.equal((await call(path, 200, a)).status, 'CONFIRMED');
    assert.equal((await list('status=CONFIRMED')).meta.total, 1);
    assert.equal((await call('/dashboard/summary', 200, a)).distribution.CONFIRMED, 1);
    await db.cafeMembership.create({ data: { cafeId, userId: b.user.id, role: 'BARISTA' } });
    const barista = { ...b, cafeId };
    assert.deepEqual((await call(path, 200, barista)).allowedStatuses, ['PREPARING']);
    const change = (status, code) =>
      call(path + '/status', code, { ...barista, method: 'PATCH', body: { status } });
    await change('CANCELLED', 403);
    assert.deepEqual((await change('PREPARING', 200)).allowedStatuses, ['READY']);
    assert.deepEqual((await change('READY', 200)).allowedStatuses, []);
    await change('OUT_FOR_DELIVERY', 403);
    await call('/orders/' + second.id + '/status', 200, {
      ...a,
      method: 'PATCH',
      body: { status: 'REJECTED', rejectionReason: 'Unavailable' },
    });
    assert.equal((await call('/orders/' + second.id, 200, a)).rejectionReason, 'Unavailable');
  } finally {
    await db.$disconnect();
  }
});
