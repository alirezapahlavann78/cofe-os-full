import type { PaymentMethod } from './orders';
export const channels = {
  COUNTER: 'پیشخوان',
  DINE_IN: 'داخل کافه',
  TAKEAWAY: 'بیرون‌بر',
  ONLINE: 'آنلاین',
} as const;
export type Channel = keyof typeof channels;
export interface Named {
  name: string;
  sortOrder: number;
}
export interface CategoryInput extends Named {
  description: string;
  english: string;
  imageUrl: string;
  visible: boolean;
  compact: boolean;
  archived: boolean;
}
export interface Category extends CategoryInput {
  id: string;
  _count: { products: number };
}
export interface ChoiceInput extends Named {
  price: string;
  isAvailable: boolean;
}
export interface GroupInput extends Named {
  currency: string;
  min: number;
  max: number;
  isAvailable: boolean;
  options: ChoiceInput[];
}
export interface Group extends GroupInput {
  id: string;
  options: (ChoiceInput & { id: string })[];
}
export interface ProductInput extends Named {
  description: string;
  categoryId: string;
  imageUrl: string;
  gallery: string[];
  tags: string[];
  basePrice: string;
  currency: string;
  sku: string;
  featured: boolean;
  preparationTime: number;
  isActive: boolean;
  isAvailable: boolean;
  variants: (ChoiceInput & { sku: string })[];
  groupIds: string[];
}
export interface Product extends Omit<
  ProductInput,
  'groupIds' | 'variants' | 'sku' | 'currency' | 'categoryId' | 'description' | 'imageUrl'
> {
  id: string;
  deletedAt: string | null;
  sku: string | null;
  currency: string | null;
  categoryId: string | null;
  description: string | null;
  imageUrl: string | null;
  variants: (ChoiceInput & { sku: string | null; id: string })[];
  links: { group: Group }[];
}
export interface TableInput extends Named {
  section: string;
  capacity: number;
  description: string;
  isActive: boolean;
}
export interface CafeTable extends TableInput {
  id: string;
  token?: string | null;
  orders: { id: string }[];
}
export interface CartLine {
  productId: string;
  quantity: number;
  note: string;
  variantId?: string;
  optionIds: string[];
  expectedPrice: string;
}
export interface Checkout {
  requestId: string;
  channel: Channel;
  tableId?: string;
  items: CartLine[];
  customerNote: string;
  paymentMethod: PaymentMethod;
  currency: string;
  branchId?: string;
  /** CRM customer attribution (validated server-side against the cafe). */
  customerId?: string | null;
}
export interface PublicMenu {
  cafe: string;
  categories: {
    name: string;
    english: string;
    imageUrl: string;
    description: string;
    compact: boolean;
    products: {
      name: string;
      description: string | null;
      imageUrl: string | null;
      gallery: string[];
      currency: string;
      basePrice: string;
      featured: boolean;
      variants: { name: string; price: string }[];
      groups: { name: string; min: number; max: number; options: { name: string; price: string }[] }[];
    }[];
  }[];
}

export const inventoryUnits = {
  G: 'گرم', KG: 'کیلوگرم', ML: 'میلی‌لیتر', L: 'لیتر', PIECE: 'عدد', PACKAGE: 'بسته', BOTTLE: 'بطری', BAG: 'کیسه',
} as const;
export type InventoryUnit = keyof typeof inventoryUnits;
export type SignedId = string;
export const inventoryTabs = [
  ['', 'نمای کلی'], ['/ingredients', 'مواد اولیه'], ['/stock', 'موجودی'], ['/movements', 'گردش کالا'],
  ['/adjustments', 'اصلاح و افتتاحیه'], ['/recipes', 'دستور پخت'], ['/waste', 'ضایعات'], ['/expiry', 'انقضا'],
  ['/transfers', 'انتقال بین شعب'], ['/suppliers', 'تأمین‌کنندگان'], ['/purchase-orders', 'سفارش خرید'], ['/reports', 'گزارش‌ها'],
] as const;
