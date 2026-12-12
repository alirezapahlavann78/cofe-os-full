import 'reflect-metadata';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { CafeTenancyGuard } from '../../src/auth/guards/cafe-tenancy.guard';
import { RolesGuard } from '../../src/auth/guards/roles.guard';
import { OrdersController } from '../../src/orders/orders.controller';
const owner = { cafeId: 'a', role: 'CAFE_OWNER' };
const staff = { cafeId: 'b', role: 'CAFE_STAFF' };
function check(cafeId: string, memberships = [owner], method = 'listOrders', body = {}) {
  const req = { user: { memberships }, headers: { 'x-cafe-id': cafeId }, body, params: {}, query: {} };
  const context = {
    getClass: () => OrdersController,
    getHandler: () => OrdersController.prototype[method],
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  const reflector = new Reflector();
  return (
    new CafeTenancyGuard(reflector).canActivate(context) && new RolesGuard(reflector).canActivate(context)
  );
}
describe('order guard composition', () => {
  it('requires a validated cafe for reads, creation and updates', () => {
    for (const method of ['listOrders', 'getOrder', 'createOrder', 'updateOrderStatus'])
      expect(() => check('b', [owner], method)).toThrow();
    expect(() => check('a', [owner], 'createOrder', { cafeId: 'b' })).toThrow();
  });
  it('denies accounts without active memberships and customer roles', () => {
    expect(() => check('a', [])).toThrow();
    expect(() => check('a', [{ ...owner, role: 'CUSTOMER' }])).toThrow();
  });
  it('uses only the selected cafe role', () => {
    expect(check('b', [owner, staff])).toBe(true);
    expect(() => check('b', [owner, staff], 'updateOrderStatus')).toThrow();
    expect(check('a', [owner, staff], 'updateOrderStatus')).toBe(true);
  });
});
