/** Sprint 07 — customers, CRM segmentation and loyalty shared contracts. */

export type CustomerStatus = 'ACTIVE' | 'INACTIVE';
export type LoyaltyLedgerType = 'EARN' | 'REDEEM' | 'EXPIRE' | 'ADJUST' | 'REVERSE';
export type TierChangeReason = 'AUTO' | 'MANUAL';
export type RedemptionStatus = 'COMPLETED' | 'CANCELLED';

export const CUSTOMER_STATUSES: readonly CustomerStatus[] = ['ACTIVE', 'INACTIVE'];
export const LEDGER_TYPES: readonly LoyaltyLedgerType[] = ['EARN', 'REDEEM', 'EXPIRE', 'ADJUST', 'REVERSE'];
export const REDEMPTION_STATUSES: readonly RedemptionStatus[] = ['COMPLETED', 'CANCELLED'];

export const customerStatusLabels: Record<CustomerStatus, string> = {
  ACTIVE: 'فعال',
  INACTIVE: 'غیرفعال',
};

export const ledgerTypeLabels: Record<LoyaltyLedgerType, string> = {
  EARN: 'کسب امتیاز',
  REDEEM: 'صرف امتیاز',
  EXPIRE: 'انقضای امتیاز',
  ADJUST: 'اصلاح دستی',
  REVERSE: 'بازگردانی استرداد',
};

export const redemptionStatusLabels: Record<RedemptionStatus, string> = {
  COMPLETED: 'انجام‌شده',
  CANCELLED: 'لغوشده',
};

export const tierReasonLabels: Record<TierChangeReason, string> = {
  AUTO: 'خودکار',
  MANUAL: 'دستی',
}

/* ── Segment condition tree ─────────────────────────────────────────────── */

export type SegmentOp = 'eq' | 'neq' | 'gte' | 'lte' | 'in' | 'contains' | 'not_contains';

export interface SegmentCondition {
  field: string;
  op: SegmentOp;
  value?: string | number | string[];
}

export interface SegmentGroup {
  op: 'AND' | 'OR';
  conditions: Array<SegmentGroup | SegmentCondition>;
}

/** Fields a segment condition may reference. Statistics come from real order data. */
export const SEGMENT_FIELDS = [
  'status',
  'tags',
  'createdDays',
  'totalOrders',
  'totalSpend',
  'lastOrderDays',
  'avgOrderValue',
  'tier',
  'points',
] as const;
export type SegmentField = (typeof SEGMENT_FIELDS)[number];

export const segmentFieldLabels: Record<SegmentField, string> = {
  status: 'وضعیت مشتری',
  tags: 'برچسب‌ها',
  createdDays: 'روز از ثبت‌نام',
  totalOrders: 'تعداد سفارش',
  totalSpend: 'مبلغ کل خرید',
  lastOrderDays: 'روز از آخرین سفارش',
  avgOrderValue: 'میانگین سبد خرید',
  tier: 'سطح عضویت',
  points: 'موجودی امتیاز',
};

export const segmentOpLabels: Record<SegmentOp, string> = {
  eq: 'برابر',
  neq: 'نابرابر',
  gte: 'بزرگتر مساوی',
  lte: 'کوچکتر مساوی',
  in: 'در میان',
  contains: 'شامل',
  not_contains: 'شامل نمی‌شود',
};

/* ── Section tabs (same shape as financeTabs/inventoryTabs) ─────────────── */

export const customersTabs = [
  ['/customers', 'همه مشتریان'],
  ['/customers/segments', 'سگمنت‌ها'],
  ['/crm/analytics', 'تحلیل‌ها'],
] as const;

export const loyaltyTabs = [
  ['/loyalty', 'نمای کلی'],
  ['/loyalty/points', 'گردش امتیاز'],
  ['/loyalty/tiers', 'سطح‌ها'],
  ['/loyalty/rewards', 'جایزه‌ها'],
  ['/loyalty/redemptions', 'سوابق صرف'],
] as const;

/* ── Views shared with the panel ────────────────────────────────────────── */

export interface CustomerStats {
  orderCount: number;
  totalSpend: string;
  averageOrderValue: string;
  lastOrderAt: string | null;
  registeredAt: string;
  favoriteProductName: string | null;
  preferredBranchName: string | null;
}

export interface CustomerView {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string;
  tags: string[];
  status: CustomerStatus;
  createdAt: string;
  updatedAt: string;
  stats: CustomerStats;
  pointsBalance: number;
  tierName: string | null;
}

export interface CustomerOrderLineView {
  id: string;
  productName: string;
  quantity: number;
  unitPrice: string;
  subtotal: string;
}

export interface CustomerOrderView {
  id: string;
  status: string;
  channel: string | null;
  branchName: string | null;
  createdAt: string;
  total: string;
  currency: string;
  paymentStatus: string;
  paidAmount: string;
  refundedAmount: string;
  refunds: Array<{ id: string; amount: string; status: string; reason: string; createdAt: string }>;
  items: CustomerOrderLineView[];
}

export interface LoyaltySettingsView {
  earnRate: string;
  pointValue: string;
  minPurchase: string;
  maxEarnPerOrder: number;
  pendingDays: number;
  expiryDays: number;
  updatedAt: string;
}

export interface LoyaltyAccountView {
  customerId: string;
  customerName: string;
  balance: number;
  available: number;
  pending: number;
  earnedTotal: number;
  redeemedTotal: number;
  expiredTotal: number;
  reversedTotal: number;
}

export interface LoyaltyLedgerView {
  id: string;
  customerId: string;
  customerName: string;
  type: LoyaltyLedgerType;
  points: number;
  balanceAfter: number;
  reason: string;
  availableAt: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface MembershipTierView {
  id: string;
  name: string;
  sortOrder: number;
  minSpend: string;
  minOrders: number;
  benefits: string[];
  validityDays: number;
  isActive: boolean;
}

export interface TierHistoryView {
  id: string;
  fromTierName: string | null;
  toTierName: string | null;
  reason: TierChangeReason;
  validUntil: string | null;
  createdAt: string;
}

export interface RewardView {
  id: string;
  name: string;
  description: string;
  requiredPoints: number;
  stock: number | null;
  isActive: boolean;
  expiresAt: string | null;
  redeemedCount: number;
}

export interface RedemptionView {
  id: string;
  customerId: string;
  customerName: string;
  rewardId: string;
  rewardName: string;
  pointsSpent: number;
  status: RedemptionStatus;
  cancelledAt: string | null;
  createdAt: string;
}

export interface SegmentView {
  id: string;
  name: string;
  description: string;
  conditions: SegmentGroup;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface SegmentStatistics {
  memberCount: number;
  totalCustomers: number;
}

export interface CrmAnalytics {
  range: { from: string; to: string };
  totals: {
    totalCustomers: number;
    newCustomers: number;
    returningCustomers: number;
    activeCustomers: number;
    inactiveCustomers: number;
    neverOrdered: number;
  };
  rates: {
    repeatPurchaseRate: string;
    retentionRate: string;
    averageOrderValue: string;
    customerLifetimeValue: string;
    loyaltyParticipation: string;
  };
  loyalty: {
    pointsIssued: number;
    pointsRedeemed: number;
    pointsExpired: number;
    pointsOutstanding: number;
    accounts: number;
  };
  tierDistribution: Array<{ tier: string; count: number }>;
  segmentDistribution: Array<{ segment: string; count: number }>;
  topCustomers: Array<{ id: string; name: string; orderCount: number; totalSpend: string }>;
  acquisitionTrend: Array<{ day: string; count: number }>;
  limitations: string[];
}
