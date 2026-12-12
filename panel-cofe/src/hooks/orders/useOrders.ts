'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrderQuery, OrderResponseDto, UpdateOrderStatusDto } from '@cafe/contracts/orders';
import { ordersRepository as api } from '@/lib/orders/client';

// The provider is mounted for exactly one authenticated user and cafe.
export const POLL_MS = 10000;
export function useOrders(filters: OrderQuery) {
  return useQuery({
    queryKey: ['operations', 'orders', filters],
    queryFn: () => api.list(filters),
    refetchInterval: POLL_MS,
  });
}
export function useOrder(id: string) {
  return useQuery({
    queryKey: ['operations', 'detail', id],
    queryFn: () => api.get(id),
    refetchInterval: POLL_MS,
  });
}
export function useSummary() {
  return useQuery({ queryKey: ['operations', 'summary'], queryFn: api.summary, refetchInterval: POLL_MS });
}
export function useTransition(order: OrderResponseDto) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateOrderStatusDto) => api.updateStatus(order.id, input),
    retry: false,
    onSuccess: (updated) => cache.setQueryData(['operations', 'detail', order.id], updated),
    onSettled: () => cache.invalidateQueries({ queryKey: ['operations'] }),
  });
}
