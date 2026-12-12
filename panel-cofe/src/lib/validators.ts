import { z } from 'zod';
import { ORDER_STATUSES } from '@cafe/contracts';

export const OrderStatusSchema = z.enum(ORDER_STATUSES);
export const PaymentMethodSchema = z.union([
  z.enum(['ONLINE', 'CASH', 'WALLET', 'SNAPP_PAY', 'TARA', 'OTHER']),
  z.literal('SNAPPAY'),
]);
export const PaymentStatusSchema = z.enum(['PAID', 'PENDING', 'FAILED', 'CASH_ON_DELIVERY']);

export const OrderListFiltersSchema = z.object({
  search: z.string().optional(),
  status: z.union([OrderStatusSchema, z.literal('ALL')]).optional(),
  paymentMethod: z.union([PaymentMethodSchema, z.literal('ALL')]).optional(),
  paymentStatus: z.union([PaymentStatusSchema, z.literal('ALL')]).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  amountMin: z.string().optional(),
  amountMax: z.string().optional(),
  isDelivery: z.union([z.boolean(), z.literal(null)]).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export type OrderListFiltersInput = z.infer<typeof OrderListFiltersSchema>;

export const UpdateOrderStatusSchema = z.object({
  status: OrderStatusSchema,
  rejectionReason: z.string().min(3, 'دلیل رد نباید خالی باشد').optional(),
});

export type UpdateOrderStatusInput = z.infer<typeof UpdateOrderStatusSchema>;

export const UpdateNoteSchema = z.object({
  note: z.string().max(1000, 'یادداشت بیش از حد طولانی است').optional(),
});

export type UpdateNoteInput = z.infer<typeof UpdateNoteSchema>;

export const RejectionReasonSchema = z.object({
  rejectionReason: z.string().min(3, 'لطفاً دلیل رد را وارد کنید'),
});

export type RejectionReasonInput = z.infer<typeof RejectionReasonSchema>;
