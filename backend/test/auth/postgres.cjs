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

test('Menu, POS, tables and public QR on isolated cafes', async (t) => {
  const db = new PrismaClient();
  try {
    const signup = (cafeName) => call('/auth/register', 201, { body: { ...credentials(), cafeName } });
    const a = await signup('Cafe A'),
      b = await signup('Cafe B'),
      customer = await signup();
    const cafeId = a.user.cafeId;
    const write = (path, body, method = 'POST', code = method === 'POST' ? 201 : 200, actor = a) =>
      call(path, code, { ...actor, method, body });
    const cat = {
      name: 'Coffee',
      english: 'Coffee',
      sortOrder: 1,
      imageUrl: '',
      description: '',
      visible: true,
      compact: false,
      archived: false,
    };
    const category = await write('/menu/categories', cat);
    const choice = { name: 'Oat', isAvailable: true, sortOrder: 0, price: '0.10' };
    const group = {
      name: 'Milk',
      currency: 'IRT',
      sortOrder: 0,
      min: 1,
      max: 1,
      isAvailable: true,
      options: [choice, { ...choice, name: 'Cow' }],
    };
    const g = await write('/menu/groups', group);
    const product = {
      name: 'Flat white',
      sortOrder: 1,
      description: '',
      imageUrl: '',
      tags: [],
      gallery: [],
      sku: 'PRIVATE',
      basePrice: '1.23',
      currency: 'IRT',
      categoryId: category.id,
      isAvailable: true,
      isActive: true,
      featured: true,
      preparationTime: 1,
      groupIds: [g.id],
      variants: [{ ...choice, sku: 'L', name: 'Large', price: '3.20' }],
    };
    const p = await write('/menu/products', product);
    const path = '/menu/products/' + p.id;
    const read = () => call(path, 200, a);
    const details = await read();
    const tableData = {
      name: 'PrivateTable',
      description: 'secret',
      section: 'staff',
      capacity: 3,
      isActive: true,
      sortOrder: 1,
    };
    const table = await write('/tables', tableData);
    const qr = '/tables/' + table.id + '/qr';
    const line = {
      productId: p.id,
      quantity: 3,
      optionIds: [details.links[0].group.options[0].id],
      variantId: details.variants[0].id,
      expectedPrice: '3.30',
      note: 'no ice',
    };
    const cart = {
      requestId: randomUUID(),
      items: [line],
      currency: 'IRT',
      customerNote: 'private',
      channel: 'COUNTER',
      paymentMethod: 'CASH',
    };
    const pos = (body, code = 201) => write('/orders/pos', body, 'POST', code);
    await t.test('cross-cafe identifiers, customer and selected staff role', async () => {
      assert.deepEqual(await call('/menu/categories', 200, b), []);
      await call(path, 404, b);
      await write(path, product, 'PUT', 400, b);
      await call('/menu/products', 403, customer);
      await call('/tables', 403, customer);
      assert.deepEqual(await call('/tables', 200, b), []);
      await write(qr, { issue: true }, 'POST', 404, b);
      await db.cafeMembership.create({ data: { cafeId, userId: customer.user.id, role: 'CAFE_STAFF' } });
      await write('/menu/categories', cat, 'POST', 403, customer);
    });
    await t.test('foreign choices, invalid counts, tampered amounts and bulk rollback', async () => {
      const cb = await write('/menu/categories', cat, 'POST', 201, b);
      const gb = await write('/menu/groups', group, 'POST', 201, b);
      const pb = await write(
        '/menu/products',
        { ...product, categoryId: cb.id, groupIds: [gb.id] },
        'POST',
        201,
        b,
      );
      const foreign = await call('/menu/products/' + pb.id, 200, b);
      await write('/menu/products/' + pb.id, product, 'PUT', 404);
      const foreignTable = await write('/tables', tableData, 'POST', 201, b);
      await pos({ ...cart, channel: 'DINE_IN', tableId: foreignTable.id }, 400);
      await pos({ ...cart, channel: 'DINE_IN' }, 400);
      await pos({ ...cart, tableId: table.id }, 400);
      await pos({ ...cart, currency: 'IRR' }, 400);
      await pos({ ...cart, items: [[]] }, 400);
      await write('/menu/availability', { ids: [p.id, pb.id], isAvailable: false }, 'PATCH', 404);
      assert.equal((await read()).isAvailable, true);
      for (const patch of [
        { optionIds: [] },
        { optionIds: details.links[0].group.options.map((o) => o.id) },
        { variantId: foreign.variants[0].id },
        { optionIds: [foreign.links[0].group.options[0].id] },
        { productId: pb.id },
      ])
        await pos({ ...cart, items: [{ ...line, ...patch }] }, 400);
      await pos({ ...cart, total: '0' }, 400);
      await pos({ ...cart, items: [{ ...line, expectedPrice: '0' }] }, 409);
      await write(
        '/orders',
        {
          cafeId,
          items: [{ productId: p.id, quantity: 1 }],
          discount: '0',
          deliveryFee: '0',
          currency: 'USD',
          paymentMethod: 'CASH',
          estimatedPreparationTime: 1,
        },
        'POST',
        400,
      );
    });
    await t.test('retry creates one order with authoritative decimal snapshots', async () => {
      const [first, again] = await Promise.all([pos(cart), pos(cart)]);
      assert.equal(first.id, again.id);
      assert.equal(first.total, '9.9');
      assert.equal(first.items[0].variantSnapshot.name, 'Large');
      assert.equal(first.items[0].note, 'no ice');
      await pos({ ...cart, channel: 'ONLINE' }, 409);
    });
    await t.test('concurrent table assignment and terminal release', async () => {
      const dine = () => ({ ...cart, channel: 'DINE_IN', tableId: table.id, requestId: randomUUID() });
      const responses = await Promise.all(
        [1, 2].map(() =>
          fetch(base + '/orders/pos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.accessToken}` },
            body: JSON.stringify(dine()),
          }),
        ),
      );
      assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
      const list = async () => (await call('/tables', 200, a))[0].orders;
      const orders = await list();
      assert.equal(orders.length, 1);
      await write('/tables/' + table.id, { ...tableData, isActive: false }, 'PUT', 409);
      await write('/orders/' + orders[0].id + '/status', { status: 'CANCELLED' }, 'PATCH');
      assert.deepEqual(await list(), []);
      await pos(dine());
    });
    await t.test('anonymous allowlist, rotation, revocation', async () => {
      const issue = async () => '/public/menu/' + (await write(qr, { issue: true })).token;
      const url = await issue();
      const menu = await call(url, 200);
      assert.equal(menu.categories[0].products[0].name, product.name);
      assert.doesNotMatch(
        JSON.stringify(menu),
        /"id"|cafeId|userId|sku|PRIVATE|secret|staff|private|PrivateTable|token|email|orders/,
      );
      const next = await issue();
      await call(url, 404);
      await call('/public/menu/bad', 404);
      await write(qr, { issue: false });
      await call(next, 404);
    });
    await t.test('visibility, sorting, channels, inactive table and search', async () => {
      await write('/menu/categories/' + category.id, { ...cat, archived: true }, 'PUT');
      assert.equal((await call('/menu/preview', 200, a)).categories.length, 0);
      await pos({ ...cart, requestId: randomUUID() }, 400);
      await write('/menu/categories/' + category.id, { ...cat, sortOrder: 7 }, 'PUT');
      assert.equal((await read()).categoryId, category.id);
      assert.equal((await call('/menu/categories?search=coffee', 200, a))[0].sortOrder, 7);
      assert.equal((await call('/menu/products?search=PRIVATE&limit=1&page=2', 200, a)).data.length, 0);
      for (const channel of ['TAKEAWAY', 'ONLINE'])
        assert.equal((await pos({ ...cart, channel, requestId: randomUUID() })).channel, channel);
      const vacant = await write('/tables', { ...tableData, name: 'Back' });
      const code = await write('/tables/' + vacant.id + '/qr', { issue: true });
      await write('/tables/' + vacant.id, { ...tableData, name: 'Back', isActive: false }, 'PUT');
      await call('/public/menu/' + code.token, 404);
      await pos({ ...cart, requestId: randomUUID(), channel: 'DINE_IN', tableId: vacant.id }, 400);
    });
    await t.test('unavailability, archive, restore and historical receipt', async () => {
      await write('/menu/availability', { ids: [p.id], isAvailable: false }, 'PATCH');
      await pos({ ...cart, requestId: randomUUID() }, 400);
      await write(path, { ...product, basePrice: '8', variants: [] }, 'PUT');
      await write(path + '/archive', { archived: true }, 'PATCH');
      assert.equal((await call('/menu/products', 200, a)).meta.total, 0);
      await write(path + '/archive', { archived: false }, 'PATCH');
      const again = await pos(cart);
      assert.equal(again.total, '9.9');
      assert.equal(again.items[0].unitPriceSnapshot, '3.3');
    });
  } finally {
    await db.$disconnect();
  }
});
