import type { Money, UpdateOrderStatusDto } from '@cafe/contracts';
import type { OrderDetailVm, OrderListFilters, OrderListResultVm, PaymentMethod } from '@/types/frontend';
import { canTransition } from '@/lib/status';

const money = (value: number): Money => String(value) as Money;

const customers = [
  { id: 'customer-1', name: 'سارا احمدی', email: 'sara@example.ir' },
  { id: 'customer-2', name: 'علی رضایی', email: 'ali@example.ir' },
  { id: 'customer-3', name: 'مریم کریمی', email: 'maryam@example.ir' },
  { id: 'customer-4', name: 'امید محمدی', email: 'omid@example.ir' },
  { id: 'customer-5', name: 'نیلوفر حسینی', email: 'niloufar@example.ir' },
] as const;

const baseOrders: Array<Omit<OrderDetailVm, 'paymentMethod'> & { paymentMethod: PaymentMethod }> = [
  {
    id: 'ord-1001', userId: 'user-1', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۰۱',
    customer: customers[0], receiverName: 'سارا احمدی', receiverPhone: '۰۹۱۲۳۴۵۶۷۸۹', deliveryAddress: 'تهران، خیابان ولیعصر، پلاک ۱۲',
    trackingNumber: 'TRK-1001', isDelivery: true, paymentStatus: 'PAID',
    items: [
      { id: 'item-1', productId: 'product-1', productNameSnapshot: 'اسپرسو دبل', productImageSnapshot: null, unitPriceSnapshot: money(95000), quantity: 2, modifiersSnapshot: [], subtotal: money(190000) },
      { id: 'item-2', productId: 'product-2', productNameSnapshot: 'کیک شکلاتی', productImageSnapshot: null, unitPriceSnapshot: money(120000), quantity: 1, modifiersSnapshot: [{ id: 'mod-1', name: 'خامه اضافه', price: money(20000), quantity: 1 }], subtotal: money(140000) },
    ],
    subtotal: money(330000), discount: money(30000), deliveryFee: money(45000), total: money(345000), currency: 'IRT',
    paymentMethod: 'ONLINE', status: 'COMPLETED', customerNote: 'لطفاً قهوه را متوسط‌دم بفرستید.', estimatedPreparationTime: 25,
    createdAt: '2026-09-19T08:15:00.000Z', updatedAt: '2026-09-19T09:05:00.000Z', completedAt: '2026-09-19T09:05:00.000Z',
    courier: { name: 'پیک: رضا', vehicle: 'موتور', rating: 4.8, estimatedArrival: 'تحویل شد', currentLocation: { lat: 35.7219, lng: 51.3347, address: 'کافه رُست' } },
  },
  {
    id: 'ord-1002', userId: 'user-2', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۰۲',
    customer: customers[1], receiverName: 'علی رضایی', receiverPhone: '۰۹۱۲۹۸۷۶۵۴۳', deliveryAddress: 'تهران، میدان ونک، ساختمان نگین',
    trackingNumber: 'TRK-1002', isDelivery: true, paymentStatus: 'PAID',
    items: [
      { id: 'item-3', productId: 'product-3', productNameSnapshot: 'لته ولف', productImageSnapshot: null, unitPriceSnapshot: money(135000), quantity: 1, modifiersSnapshot: [], subtotal: money(135000) },
      { id: 'item-4', productId: 'product-4', productNameSnapshot: 'ساندویچ صبحانه', productImageSnapshot: null, unitPriceSnapshot: money(210000), quantity: 1, modifiersSnapshot: [], subtotal: money(210000) },
    ],
    subtotal: money(345000), discount: money(0), deliveryFee: money(50000), total: money(395000), currency: 'IRT',
    paymentMethod: 'SNAPPAY', status: 'OUT_FOR_DELIVERY', customerNote: null, estimatedPreparationTime: 30,
    createdAt: '2026-09-19T09:05:00.000Z', updatedAt: '2026-09-19T09:38:00.000Z',
    courier: { name: 'پیک: امیر', vehicle: 'موتور', rating: 4.6, estimatedArrival: 'حدود ۱۲ دقیقه', currentLocation: { lat: 35.7100, lng: 51.3300, address: 'میدان ونک' } },
  },
  {
    id: 'ord-1003', userId: 'user-3', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۰۳',
    customer: customers[2], receiverName: 'مریم کریمی', receiverPhone: '۰۹۱۲۱۱۱۲۲۳۳', deliveryAddress: null, trackingNumber: null, isDelivery: false, paymentStatus: 'CASH_ON_DELIVERY',
    items: [
      { id: 'item-5', productId: 'product-5', productNameSnapshot: 'چای ماسالا', productImageSnapshot: null, unitPriceSnapshot: money(85000), quantity: 2, modifiersSnapshot: [], subtotal: money(170000) },
    ],
    subtotal: money(170000), discount: money(10000), deliveryFee: money(0), total: money(160000), currency: 'IRT',
    paymentMethod: 'CASH', status: 'PREPARING', customerNote: 'شیر کم‌چرب باشد.', estimatedPreparationTime: 15,
    createdAt: '2026-09-19T09:22:00.000Z', updatedAt: '2026-09-19T09:30:00.000Z',
  },
  {
    id: 'ord-1004', userId: 'user-4', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۰۴',
    customer: customers[3], receiverName: 'امید محمدی', receiverPhone: '۰۹۱۲۴۴۴۵۵۶۶', deliveryAddress: 'تهران، سعادت‌آباد، بلوار دریا',
    trackingNumber: 'TRK-1004', isDelivery: true, paymentStatus: 'PENDING',
    items: [
      { id: 'item-6', productId: 'product-6', productNameSnapshot: 'موکا کارامل', productImageSnapshot: null, unitPriceSnapshot: money(145000), quantity: 1, modifiersSnapshot: [], subtotal: money(145000) },
      { id: 'item-7', productId: 'product-7', productNameSnapshot: 'کروسان کره‌ای', productImageSnapshot: null, unitPriceSnapshot: money(90000), quantity: 2, modifiersSnapshot: [], subtotal: money(180000) },
    ],
    subtotal: money(325000), discount: money(0), deliveryFee: money(45000), total: money(370000), currency: 'IRT',
    paymentMethod: 'ONLINE', status: 'PENDING', customerNote: null, estimatedPreparationTime: 25,
    createdAt: '2026-09-19T09:42:00.000Z', updatedAt: '2026-09-19T09:42:00.000Z',
  },
  {
    id: 'ord-1005', userId: 'user-5', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۰۵',
    customer: customers[4], receiverName: 'نیلوفر حسینی', receiverPhone: '۰۹۱۲۷۷۷۸۸۹۹', deliveryAddress: null, trackingNumber: null, isDelivery: false, paymentStatus: 'PAID',
    items: [
      { id: 'item-8', productId: 'product-8', productNameSnapshot: 'آیس لته', productImageSnapshot: null, unitPriceSnapshot: money(125000), quantity: 1, modifiersSnapshot: [], subtotal: money(125000) },
      { id: 'item-9', productId: 'product-9', productNameSnapshot: 'وافل نوتلا', productImageSnapshot: null, unitPriceSnapshot: money(180000), quantity: 1, modifiersSnapshot: [{ id: 'mod-2', name: 'بستنی وانیلی', price: money(35000), quantity: 1 }], subtotal: money(215000) },
    ],
    subtotal: money(340000), discount: money(20000), deliveryFee: money(0), total: money(320000), currency: 'IRT',
    paymentMethod: 'WALLET', status: 'READY', customerNote: 'برای اینجا مصرف می‌شود.', estimatedPreparationTime: 20,
    createdAt: '2026-09-18T16:20:00.000Z', updatedAt: '2026-09-18T16:48:00.000Z',
  },
  {
    id: 'ord-1006', userId: 'user-1', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۰۶',
    customer: customers[0], receiverName: 'سارا احمدی', receiverPhone: '۰۹۱۲۳۴۵۶۷۸۹', deliveryAddress: 'تهران، خیابان ولیعصر، پلاک ۱۲', trackingNumber: 'TRK-1006', isDelivery: true, paymentStatus: 'FAILED',
    items: [{ id: 'item-10', productId: 'product-10', productNameSnapshot: 'قهوه ترک', productImageSnapshot: null, unitPriceSnapshot: money(105000), quantity: 1, modifiersSnapshot: [], subtotal: money(105000) }],
    subtotal: money(105000), discount: money(0), deliveryFee: money(40000), total: money(145000), currency: 'IRT', paymentMethod: 'TARA', status: 'REJECTED', customerNote: null, estimatedPreparationTime: 15, createdAt: '2026-09-18T12:10:00.000Z', updatedAt: '2026-09-18T12:18:00.000Z',
  },
  {
    id: 'ord-1007', userId: 'user-2', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۰۷', customer: customers[1], receiverName: 'علی رضایی', receiverPhone: '۰۹۱۲۹۸۷۶۵۴۳', deliveryAddress: null, trackingNumber: null, isDelivery: false, paymentStatus: 'PAID',
    items: [{ id: 'item-11', productId: 'product-11', productNameSnapshot: 'هات چاکلت', productImageSnapshot: null, unitPriceSnapshot: money(115000), quantity: 2, modifiersSnapshot: [], subtotal: money(230000) }],
    subtotal: money(230000), discount: money(15000), deliveryFee: money(0), total: money(215000), currency: 'IRT', paymentMethod: 'ONLINE', status: 'CONFIRMED', customerNote: 'بدون شکر اضافه.', estimatedPreparationTime: 18, createdAt: '2026-09-18T10:05:00.000Z', updatedAt: '2026-09-18T10:12:00.000Z',
  },
  {
    id: 'ord-1008', userId: 'user-3', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۰۸', customer: customers[2], receiverName: 'مریم کریمی', receiverPhone: '۰۹۱۲۱۱۱۲۲۳۳', deliveryAddress: 'تهران، میدان ونک، ساختمان نگین', trackingNumber: 'TRK-1008', isDelivery: true, paymentStatus: 'PAID',
    items: [{ id: 'item-12', productId: 'product-12', productNameSnapshot: 'سالاد سزار', productImageSnapshot: null, unitPriceSnapshot: money(280000), quantity: 1, modifiersSnapshot: [], subtotal: money(280000) }, { id: 'item-13', productId: 'product-13', productNameSnapshot: 'آب پرتقال طبیعی', productImageSnapshot: null, unitPriceSnapshot: money(65000), quantity: 2, modifiersSnapshot: [], subtotal: money(130000) }],
    subtotal: money(410000), discount: money(0), deliveryFee: money(50000), total: money(460000), currency: 'IRT', paymentMethod: 'OTHER', status: 'DELIVERED', customerNote: null, estimatedPreparationTime: 35, createdAt: '2026-09-17T18:30:00.000Z', updatedAt: '2026-09-17T19:20:00.000Z', completedAt: '2026-09-17T19:20:00.000Z',
  },
  {
    id: 'ord-1009', userId: 'user-4', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۰۹', customer: customers[3], receiverName: 'امید محمدی', receiverPhone: '۰۹۱۲۴۴۴۵۵۶۶', deliveryAddress: null, trackingNumber: null, isDelivery: false, paymentStatus: 'PAID',
    items: [{ id: 'item-14', productId: 'product-14', productNameSnapshot: 'کاپوچینو', productImageSnapshot: null, unitPriceSnapshot: money(110000), quantity: 1, modifiersSnapshot: [], subtotal: money(110000) }, { id: 'item-15', productId: 'product-15', productNameSnapshot: 'براونی گردو', productImageSnapshot: null, unitPriceSnapshot: money(95000), quantity: 1, modifiersSnapshot: [], subtotal: money(95000) }],
    subtotal: money(205000), discount: money(0), deliveryFee: money(0), total: money(205000), currency: 'IRT', paymentMethod: 'CASH', status: 'CANCELLED', customerNote: 'سفارش تکراری بود.', estimatedPreparationTime: 20, createdAt: '2026-09-17T14:05:00.000Z', updatedAt: '2026-09-17T14:12:00.000Z',
  },
  {
    id: 'ord-1010', userId: 'user-5', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۱۰', customer: customers[4], receiverName: 'نیلوفر حسینی', receiverPhone: '۰۹۱۲۷۷۷۸۸۹۹', deliveryAddress: 'تهران، سعادت‌آباد، بلوار دریا', trackingNumber: 'TRK-1010', isDelivery: true, paymentStatus: 'PAID',
    items: [{ id: 'item-16', productId: 'product-16', productNameSnapshot: 'فلت وایت', productImageSnapshot: null, unitPriceSnapshot: money(130000), quantity: 1, modifiersSnapshot: [], subtotal: money(130000) }, { id: 'item-17', productId: 'product-17', productNameSnapshot: 'کیک هویج', productImageSnapshot: null, unitPriceSnapshot: money(105000), quantity: 1, modifiersSnapshot: [], subtotal: money(105000) }],
    subtotal: money(235000), discount: money(10000), deliveryFee: money(45000), total: money(270000), currency: 'IRT', paymentMethod: 'ONLINE', status: 'COMPLETED', customerNote: null, estimatedPreparationTime: 25, createdAt: '2026-09-16T11:45:00.000Z', updatedAt: '2026-09-16T12:25:00.000Z', completedAt: '2026-09-16T12:25:00.000Z',
  },
  {
    id: 'ord-1011', userId: 'user-1', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۱۱', customer: customers[0], receiverName: 'سارا احمدی', receiverPhone: '۰۹۱۲۳۴۵۶۷۸۹', deliveryAddress: null, trackingNumber: null, isDelivery: false, paymentStatus: 'PAID',
    items: [{ id: 'item-18', productId: 'product-18', productNameSnapshot: 'چای سبز', productImageSnapshot: null, unitPriceSnapshot: money(75000), quantity: 2, modifiersSnapshot: [], subtotal: money(150000) }],
    subtotal: money(150000), discount: money(0), deliveryFee: money(0), total: money(150000), currency: 'IRT', paymentMethod: 'WALLET', status: 'PENDING', customerNote: null, estimatedPreparationTime: 12, createdAt: '2026-09-16T09:10:00.000Z', updatedAt: '2026-09-16T09:10:00.000Z',
  },
  {
    id: 'ord-1012', userId: 'user-2', cafeId: 'cafe-1', cafeName: 'کافه رُست', orderNumber: '۱۴۰۲-۱۰۱۲', customer: customers[1], receiverName: 'علی رضایی', receiverPhone: '۰۹۱۲۹۸۷۶۵۴۳', deliveryAddress: 'تهران، میدان ونک، ساختمان نگین', trackingNumber: 'TRK-1012', isDelivery: true, paymentStatus: 'PAID',
    items: [{ id: 'item-19', productId: 'product-19', productNameSnapshot: 'لته', productImageSnapshot: null, unitPriceSnapshot: money(120000), quantity: 1, modifiersSnapshot: [], subtotal: money(120000) }, { id: 'item-20', productId: 'product-20', productNameSnapshot: 'املت صبحانه', productImageSnapshot: null, unitPriceSnapshot: money(160000), quantity: 1, modifiersSnapshot: [], subtotal: money(160000) }],
    subtotal: money(280000), discount: money(0), deliveryFee: money(50000), total: money(330000), currency: 'IRT', paymentMethod: 'SNAPPAY', status: 'OUT_FOR_DELIVERY', customerNote: 'لطفاً زودتر ارسال شود.', estimatedPreparationTime: 25, createdAt: '2026-09-15T17:35:00.000Z', updatedAt: '2026-09-15T18:05:00.000Z',
    courier: { name: 'پیک: کاوه', vehicle: 'موتور', rating: 4.9, estimatedArrival: 'حدود ۸ دقیقه', currentLocation: { lat: 35.7150, lng: 51.3380, address: 'بلوار کشاورز' } },
  },
];

let orders: OrderDetailVm[] = baseOrders.map((order) => ({ ...order, items: order.items.map((item) => ({ ...item, modifiersSnapshot: item.modifiersSnapshot.map((modifier) => ({ ...modifier })) })) }));

function matches(order: OrderDetailVm, filters: OrderListFilters): boolean {
  const query = (filters.search ?? '').trim().toLocaleLowerCase('fa');
  if (query) {
    const searchable = [order.orderNumber, order.customer.name, order.receiverName, order.trackingNumber, order.id, order.customerNote].filter(Boolean).join(' ').toLocaleLowerCase('fa');
    if (!searchable.includes(query)) return false;
  }
  if (filters.status && filters.status !== 'ALL' && order.status !== filters.status) return false;
  if (filters.paymentMethod && filters.paymentMethod !== 'ALL' && order.paymentMethod !== filters.paymentMethod) return false;
  if (filters.paymentStatus && filters.paymentStatus !== 'ALL' && order.paymentStatus !== filters.paymentStatus) return false;
  if (filters.isDelivery !== null && filters.isDelivery !== undefined && order.isDelivery !== filters.isDelivery) return false;
  const createdAt = new Date(order.createdAt).getTime();
  if (filters.dateFrom && createdAt < new Date(`${filters.dateFrom}T00:00:00`).getTime()) return false;
  if (filters.dateTo && createdAt > new Date(`${filters.dateTo}T23:59:59`).getTime()) return false;
  const total = Number(order.total);
  if (filters.amountMin && total < Number(filters.amountMin)) return false;
  if (filters.amountMax && total > Number(filters.amountMax)) return false;
  return true;
}

function clone(order: OrderDetailVm): OrderDetailVm {
  return { ...order, items: order.items.map((item) => ({ ...item, modifiersSnapshot: [...item.modifiersSnapshot] })) };
}

export const mockOrdersRepository = {
  async list(filters: OrderListFilters): Promise<OrderListResultVm> {
    await Promise.resolve();
    const filtered = orders.filter((order) => matches(order, filters)).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters.limit ?? 20));
    const start = (page - 1) * limit;
    return { data: filtered.slice(start, start + limit).map(clone), meta: { page, limit, total: filtered.length, totalPages: Math.max(1, Math.ceil(filtered.length / limit)) } };
  },

  async get(id: string): Promise<OrderDetailVm | null> {
    await Promise.resolve();
    const order = orders.find((item) => item.id === id);
    return order ? clone(order) : null;
  },

  async updateStatus(id: string, input: UpdateOrderStatusDto): Promise<OrderDetailVm> {
    await Promise.resolve();
    const index = orders.findIndex((item) => item.id === id);
    if (index === -1) throw new Error('سفارش پیدا نشد');
    const current = orders[index];
    if (!canTransition(current.status, input.status)) throw new Error(`انتقال از وضعیت ${current.status} به ${input.status} مجاز نیست`);
    const updated: OrderDetailVm = { ...clone(current), status: input.status, rejectionReason: input.rejectionReason ?? current.rejectionReason, updatedAt: new Date().toISOString() };
    if (input.status === 'COMPLETED') updated.completedAt = new Date().toISOString();
    orders[index] = updated;
    return clone(updated);
  },

  async updateNote(id: string, note: string | null): Promise<OrderDetailVm> {
    await Promise.resolve();
    const index = orders.findIndex((item) => item.id === id);
    if (index === -1) throw new Error('سفارش پیدا نشد');
    orders[index] = { ...clone(orders[index]), customerNote: note, updatedAt: new Date().toISOString() };
    return clone(orders[index]);
  },
};

export function resetMockOrders(): void {
  orders = baseOrders.map(clone);
}
