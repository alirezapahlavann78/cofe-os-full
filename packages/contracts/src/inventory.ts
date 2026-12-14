import type { InventoryUnit } from './catalog';

export type MovementType =
  | 'OPENING_BALANCE' | 'PURCHASE_RECEIVED' | 'SALE_CONSUMPTION' | 'MANUAL_INCREASE' | 'MANUAL_DECREASE'
  | 'WASTE' | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'STOCK_COUNT_ADJUSTMENT' | 'REVERSAL';
export const movementTypes: Record<MovementType, string> = {
  OPENING_BALANCE: 'موجودی افتتاحیه', PURCHASE_RECEIVED: 'رسید خرید', SALE_CONSUMPTION: 'مصرف فروش',
  MANUAL_INCREASE: 'افزایش دستی', MANUAL_DECREASE: 'کاهش دستی', WASTE: 'ضایعات', TRANSFER_OUT: 'خروج انتقال',
  TRANSFER_IN: 'ورود انتقال', STOCK_COUNT_ADJUSTMENT: 'اصلاح انبارگردانی', REVERSAL: 'برگشت سند',
};
export const wasteReasons: Record<string, string> = {
  EXPIRED: 'منقضی شده', SPOILED: 'فاسد شده', PREPARATION_ERROR: 'خطای آماده‌سازی', DAMAGED: 'آسیب‌دیده',
  SPILLAGE: 'ریختن', QUALITY_REJECTION: 'رد کیفیت', OTHER: 'سایر',
};
export const negativePolicies: Record<string, string> = {
  BLOCK: 'جلوگیری از موجودی منفی (پیش‌فرض)', ALLOW: 'اجازه موجودی منفی', MANAGER_OVERRIDE: 'فقط با تأیید مدیر',
};
export const poStatusLabels: Record<string, string> = {
  DRAFT: 'پیش‌نویس', SUBMITTED: 'ارسال‌شده', APPROVED: 'تأییدشده', ORDERED: 'سفارش‌شده',
  PARTIALLY_RECEIVED: 'دریافت جزئی', RECEIVED: 'دریافت کامل', CANCELLED: 'لغو‌شده',
};
export const transferStatusLabels: Record<string, string> = {
  PENDING: 'در انتظار تأیید', APPROVED: 'تأییدشده', IN_TRANSIT: 'در مسیر', PARTIALLY_RECEIVED: 'دریافت جزئی',
  RECEIVED: 'دریافت کامل', REJECTED: 'رد‌شده', CANCELLED: 'لغو‌شده', CLOSED: 'بسته‌شده با کسری',
};
export const alertTypes: Record<string, string> = {
  LOW_STOCK: 'موجودی کم', OUT_OF_STOCK: 'اتمام موجودی', EXPIRING_SOON: 'نزدیک انقضا', EXPIRED: 'منقضی',
  PO_PENDING: 'سفارش خرید باز', TRANSFER_PENDING: 'انتقال باز', DISCREPANCY: 'مغایرت شمارش',
};

export interface PageMeta { page: number; limit: number; total: number; totalPages: number }
export interface Paged<T> { data: T[]; meta: PageMeta }
export interface Branch {
  id: string; name: string; code: string; currency: string; address: string; phone: string; contactName: string;
  openingHours: string; isActive: boolean; trackedIngredients?: number; createdAt?: string;
  _count?: { stockBalances: number; purchaseOrders: number; orders: number };
}
export interface IngredientCategory {
  id: string; name: string; english: string; description: string; sortOrder: number; isActive: boolean;
  archived: boolean; _count?: { ingredients: number };
}
export interface Ingredient {
  id: string; name: string; english: string; code: string; description: string; baseUnit: InventoryUnit;
  imageUrl: string; categoryId: string; isActive: boolean; minStock: string; preferredStock: string;
  defaultSupplierId: string | null; notes: string; archivedAt: string | null; createdAt: string; updatedAt: string;
  category?: { name: string }; defaultSupplier?: { id?: string; name: string } | null;
  supplierLinks?: { supplier: { id: string; name: string } }[];
}
export interface Supplier {
  id: string; name: string; code: string; contactName: string; phone: string; email: string; address: string;
  notes: string; isActive: boolean; archivedAt: string | null; _count?: { ingredients: number; purchaseOrders: number };
  ingredients?: { ingredient: { name: string; code: string; baseUnit: InventoryUnit } }[];
  purchaseOrders?: { id: string; number: string; status: string; currency: string; createdAt: string }[];
}
export interface StockRow {
  id: string; branchId: string; branchName: string; ingredientId: string; ingredientName: string; ingredientCode: string;
  unit: InventoryUnit; quantity: string; inTransit: string; total: string; reserved: string; avgCost: string;
  lastMovementAt: string | null; minStock: string; preferredStock: string; status: 'ok' | 'low' | 'out'; archived: boolean;
  isActive: boolean; batches: number; expiredBatches: number; expiringBatches: number;
}
export interface StockResponse extends Paged<StockRow> {
  totals: { value: string; low: number; out: number; expiring: number; expired: number };
  branches: { id: string; name: string; currency: string }[];
}
export interface Movement {
  id: string; branchId: string; ingredientId: string; type: MovementType; quantity: string; balanceAfter: string;
  unitCost: string | null; totalCost: string | null; referenceType: string | null; referenceId: string | null;
  reversalOfId: string | null; userId: string; note: string; createdAt: string;
  ingredient: { name: string; baseUnit: InventoryUnit; code: string }; branch: { name: string };
}
export interface Batch {
  id: string; branchId: string; ingredientId: string; code: string; receivedQuantity: string; remainingQuantity: string;
  unitCost: string; receivedAt: string; expiresAt: string | null; note: string; status: string;
  ingredient: { name: string; baseUnit: InventoryUnit }; branch: { name: string };
  supplier?: { name: string } | null; purchaseOrder?: { number: string } | null;
}
export interface WasteRecord {
  id: string; branchId: string; ingredientId: string; quantity: string; unit: InventoryUnit; baseQuantity: string;
  reason: string; description: string; evidenceUrl: string; userId: string; movementId: string; createdAt: string;
  ingredient: { name: string; baseUnit: InventoryUnit }; branch: { name: string }; batch?: { code: string } | null;
}
export interface InventoryAlert {
  id: string; branchId: string; ingredientId: string | null; type: string; severity: string; title: string;
  detail: string; referenceType: string | null; referenceId: string | null; acknowledgedAt: string | null;
  acknowledgedBy: string | null; resolvedAt: string | null; createdAt: string;
  ingredient?: { name: string } | null; branch: { name: string };
}
export interface RecipeLineView {
  id: string; ingredientId: string; quantity: string; enteredQuantity: string; enteredUnit: InventoryUnit;
  unitCost: string; ingredient: { name: string; code: string; baseUnit: InventoryUnit };
}
export interface RecipeView {
  id: string; productId: string; variantId: string | null; variantKey: string; version: number; active: boolean;
  notes: string; createdBy: string; createdAt: string; cost: string; price: string; estimatedMargin: string | null;
  estimateIncomplete: boolean; product: { name: string; basePrice: string; currency: string };
  variant?: { name: string; price: string } | null; lines: RecipeLineView[];
}
export interface RecipeListResponse extends Paged<RecipeView> {
  missing: string[];
  products: { id: string; name: string; variants: { id: string; name: string }[] }[];
}
export interface PurchaseOrderLine {
  id: string; ingredientId: string; quantity: string; unit: InventoryUnit; baseQuantity: string; receivedBase: string;
  expectedUnitCost: string; expectedBaseCost: string; note: string;
  ingredient: { name: string; code: string; baseUnit: InventoryUnit };
}
export interface PurchaseOrder {
  id: string; number: string; branchId: string; supplierId: string; status: string; currency: string;
  expectedDate: string | null; notes: string; submittedAt: string | null; approvedAt: string | null; orderedAt: string | null;
  cancelledAt: string | null; createdAt: string; lines?: PurchaseOrderLine[];
  supplier: { name: string; code?: string }; branch: { name: string; code?: string };
  receipts?: { id: string; receivedAt: string; note: string; lines: { id: string; ingredient: { name: string }; baseQuantity: string; unitCost: string }[] }[];
  _count?: { lines: number };
}
export interface TransferLine {
  id: string; ingredientId: string; quantity: string; unit: InventoryUnit; baseQuantity: string; receivedBase: string;
  unitCost: string; note: string; ingredient: { name: string; code: string; baseUnit: InventoryUnit };
}
export interface StockTransfer {
  id: string; number: string; fromBranchId: string; toBranchId: string; status: string; notes: string;
  approvedAt: string | null; dispatchedAt: string | null; receivedAt: string | null; closedAt: string | null;
  rejectReason: string; cancelReason: string; createdAt: string; lines: TransferLine[];
  fromBranch: { name: string; code?: string; currency?: string }; toBranch: { name: string; code?: string };
  receipts?: { id: string; createdAt: string; note: string; lines: { id: string; ingredient: { name: string }; baseQuantity: string }[] }[];
  _count?: { lines: number };
}
export interface InventoryOverview {
  branches: { id: string; name: string; code: string; trackedIngredients: number }[];
  settings: { negativeStockPolicy: string; expiryAlertDays: number };
  stock: { totals: StockResponse['totals'] };
  alerts: { counts: Record<string, number>; data: InventoryAlert[] };
  recent: Movement[];
}
