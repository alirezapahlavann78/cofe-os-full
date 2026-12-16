/** Sprint 06 — finance, cash registers and payments shared contracts. */

export type PaymentStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
export type OrderPaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
export type RegisterSessionStatus = 'OPEN' | 'CLOSED';
export type ExpenseStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type RefundStatus = 'PENDING' | 'COMPLETED' | 'REJECTED';
export type ReconciliationStatus = 'BALANCED' | 'DISCREPANCY' | 'RESOLVED';
export type CashDirection = 'INFLOW' | 'OUTFLOW';
export type CashKind = 'PAYMENT' | 'EXPENSE' | 'REFUND' | 'MANUAL_IN' | 'MANUAL_OUT' | 'ADJUSTMENT';

export const PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'PENDING', 'COMPLETED', 'FAILED', 'CANCELLED', 'PARTIALLY_REFUNDED', 'REFUNDED',
];
export const ORDER_PAYMENT_STATUSES: readonly OrderPaymentStatus[] = [
  'UNPAID', 'PARTIALLY_PAID', 'PAID', 'PARTIALLY_REFUNDED', 'REFUNDED',
];
export const EXPENSE_STATUSES: readonly ExpenseStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];
export const REFUND_STATUSES: readonly RefundStatus[] = ['PENDING', 'COMPLETED', 'REJECTED'];
export const SESSION_STATUSES: readonly RegisterSessionStatus[] = ['OPEN', 'CLOSED'];
export const RECONCILIATION_STATUSES: readonly ReconciliationStatus[] = ['BALANCED', 'DISCREPANCY', 'RESOLVED'];
export const CASH_KINDS: readonly CashKind[] = ['PAYMENT', 'EXPENSE', 'REFUND', 'MANUAL_IN', 'MANUAL_OUT', 'ADJUSTMENT'];

export const paymentStatusLabels: Record<PaymentStatus, string> = {
  PENDING: 'در انتظار پرداخت',
  COMPLETED: 'تکمیل‌شده',
  FAILED: 'ناموفق',
  CANCELLED: 'لغو‌شده',
  PARTIALLY_REFUNDED: 'استرداد جزئی',
  REFUNDED: 'استرداد کامل',
};

export const orderPaymentStatusLabels: Record<OrderPaymentStatus, string> = {
  UNPAID: 'پرداخت‌نشده',
  PARTIALLY_PAID: 'پرداخت جزئی',
  PAID: 'پرداخت‌شده',
  PARTIALLY_REFUNDED: 'استرداد جزئی',
  REFUNDED: 'مستردشده',
};

export const expenseStatusLabels: Record<ExpenseStatus, string> = {
  PENDING: 'در انتظار تأیید',
  APPROVED: 'تأییدشده',
  REJECTED: 'ردشده',
};

export const refundStatusLabels: Record<RefundStatus, string> = {
  PENDING: 'در انتظار تأیید',
  COMPLETED: 'انجام‌شده',
  REJECTED: 'ردشده',
};

export const sessionStatusLabels: Record<RegisterSessionStatus, string> = {
  OPEN: 'باز',
  CLOSED: 'بسته',
};

export const reconciliationStatusLabels: Record<ReconciliationStatus, string> = {
  BALANCED: 'مطابق',
  DISCREPANCY: 'دارای مغایرت',
  RESOLVED: 'تسویه‌شده',
};

export const cashKindLabels: Record<CashKind, string> = {
  PAYMENT: 'دریافت وجه',
  EXPENSE: 'پرداخت هزینه',
  REFUND: 'استرداد به مشتری',
  MANUAL_IN: 'واریز دستی',
  MANUAL_OUT: 'برداشت دستی',
  ADJUSTMENT: 'اصلاحیه صندوق',
};

export const paymentMethodLabels: Record<string, string> = {
  ONLINE: 'آنلاین',
  CASH: 'نقدی',
  WALLET: 'کیف پول',
  SNAPP_PAY: 'اسنپ‌پی',
  TARA: 'تَرا',
  CARD: 'کارت',
  BANK_TRANSFER: 'انتقال بانکی',
  OTHER: 'سایر',
};

export const expenseCategoryLabels: Record<string, string> = {
  RENT: 'اجاره',
  UTILITIES: 'قبوض و انرژی',
  SALARIES: 'حقوق و دستمزد',
  INGREDIENTS: 'مواد اولیه',
  EQUIPMENT: 'تجهیزات',
  MAINTENANCE: 'تعمیرات',
  MARKETING: 'بازاریابی',
  TRANSPORT: 'حمل‌ونقل',
  TAX: 'مالیات و عوارض',
  OTHER: 'سایر',
};

export interface FinancePageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaymentView {
  id: string;
  orderId: string;
  orderRef: string | null;
  orderTotal: string | null;
  branchId: string;
  branchName: string | null;
  sessionId: string | null;
  cashierId: string;
  cashierName: string | null;
  method: string;
  amount: string;
  currency: string;
  status: string;
  reference: string;
  note: string;
  refundTotal: string;
  createdAt: string;
  completedAt: string | null;
  replay?: boolean;
}

export interface OrderPaymentsView {
  orderId: string;
  orderRef: string;
  paymentStatus: string;
  total: string;
  paidAmount: string;
  refundedAmount: string;
  outstanding: string;
  payments: PaymentView[];
}

export interface RefundView {
  id: string;
  paymentId: string;
  orderId: string;
  orderRef: string | null;
  branchId: string | null;
  branchName: string | null;
  paymentAmount: string | null;
  amount: string;
  currency: string;
  method: string;
  reason: string;
  reference: string;
  status: string;
  sessionId: string | null;
  createdBy: string;
  approvedBy: string | null;
  approvedAt: string | null;
  rejectReason: string;
  createdAt: string;
  replay?: boolean;
}

export interface CashRegisterView {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  branchId: string;
  branchName: string | null;
  openSession: { id: string; openedAt: string; openingBalance: string; openedBy: string } | null;
  openSessionId?: string | null;
}

export interface RegisterSessionView {
  id: string;
  registerId: string;
  registerName: string | null;
  registerCode: string;
  branchId: string;
  branchName: string | null;
  openedBy: string;
  openedByName: string | null;
  openedAt: string;
  openingBalance: string;
  status: string;
  closedBy: string | null;
  closedAt: string | null;
  expectedClosing: string | null;
  countedClosing: string | null;
  discrepancy: string | null;
  closeNote: string;
  transactions: number;
  replay?: boolean;
  history?: CashTransactionView[];
}

export interface CashTransactionView {
  id: string;
  sessionId: string;
  registerId: string;
  branchId: string;
  direction: string;
  kind: string;
  amount: string;
  paymentId: string | null;
  expenseId: string | null;
  refundId: string | null;
  note: string;
  createdBy: string;
  createdByName: string | null;
  createdAt: string;
  replay?: boolean;
}

export interface ExpenseView {
  id: string;
  branchId: string;
  branchName: string | null;
  sessionId: string | null;
  category: string;
  amount: string;
  currency: string;
  expenseDate: string;
  description: string;
  notes: string;
  receiptUrl: string;
  method: string;
  status: string;
  createdBy: string;
  createdByName: string | null;
  approvedBy: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  rejectReason: string;
  archived: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  replay?: boolean;
}

export interface ReconciliationView {
  id: string;
  branchId: string;
  branchName: string | null;
  date: string;
  currency: string;
  paymentsByMethod: Record<string, { total: string; count: number }>;
  paymentsTotal: string;
  refundsTotal: string;
  expensesTotal: string;
  outstandingTotal: string;
  expectedCash: string;
  recordedCash: string;
  discrepancy: string;
  status: string;
  note: string;
  computedAt: string;
  createdBy: string;
  resolvedBy: string | null;
  resolvedAt: string | null;
  snapshot?: unknown;
  replay?: boolean;
}

export interface FinanceKpis {
  range: { from: string; to: string };
  orderCount: number;
  grossSales: string;
  discounts: string;
  refundsTotal: string;
  netSales: string;
  paymentsReceived: string;
  paymentCount: number;
  outstanding: string;
  expensesApproved: string;
  expenseCount: number;
  estimatedCogs: string;
  estimatedGrossProfit: string;
  estimatedNetResult: string;
  averageOrderValue: string;
  cashBalance: string;
  paymentMethodDistribution: Record<string, { total: string; count: number }>;
  byCurrency: { currency: string; grossSales: string; paymentsReceived: string; refundsTotal: string; expensesApproved: string }[];
}

export interface FinanceDashboard {
  range: { from: string; to: string };
  branches: { id: string; name: string; currency: string }[];
  kpis: FinanceKpis;
  trend: { date: string; sales: string; payments: string; orders: number }[];
  recent: { type: string; id: string; amount: string; label: string; status: string; at: string; branchId: string }[];
  currencyNote: string | null;
}

export interface FinanceReport {
  kind: string;
  range: { fromDay: string; toDay: string };
  branches: { id: string; name: string; currency: string }[];
  kpis: FinanceKpis;
  trend: { date: string; sales: string; payments: string; orders: number }[];
  paymentsByMethod: Record<string, { total: string; count: number }>;
  expensesByCategory: { category: string; total: string; count: number }[];
  refunds: { id: string; orderId: string; amount: string; currency: string; method: string; reason: string; createdAt: string }[];
  limitation: string;
}

export interface FinanceSettingsView {
  categories: string[];
  updatedAt: string | null;
}

/** Sub-navigation for the finance panel (relative to /finance). */
export const financeTabs = [
  ['', 'نمای کلی'], ['/payments', 'پرداخت‌ها'], ['/refunds', 'استردادها'],
  ['/cash-registers', 'صندوق‌ها'], ['/sessions', 'شیفت‌های صندوق'], ['/expenses', 'هزینه‌ها'],
  ['/reconciliation', 'مغایرت‌گیری'], ['/reports', 'گزارش‌ها'], ['/settings', 'تنظیمات'],
] as const;
