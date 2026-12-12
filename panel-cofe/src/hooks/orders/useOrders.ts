'use client';

import { useCallback, useEffect, useState } from 'react';
import { ordersRepository } from '@/lib/orders/client';
import type { OrderListFilters, OrderListResultVm, OrderDetailVm } from '@/types/frontend';
import type { UpdateOrderStatusDto } from '@cafe/contracts';

export function useOrders(filters: OrderListFilters) {
  const [result, setResult] = useState<OrderListResultVm | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const filterKey = JSON.stringify(filters);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setResult(await ordersRepository.list(JSON.parse(filterKey) as OrderListFilters));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت سفارشات');
    } finally {
      setLoading(false);
    }
  }, [filterKey]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { result, loading, error, reload };
}

export function useOrder(id: string) {
  const [order, setOrder] = useState<OrderDetailVm | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOrder(await ordersRepository.get(id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت سفارش');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { order, loading, error, reload };
}

export async function changeOrderStatus(id: string, input: UpdateOrderStatusDto) {
  return ordersRepository.updateStatus(id, input);
}
