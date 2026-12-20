import {
  Utensils,
  ShoppingBasket,
  Armchair,
  LayoutDashboard,
  ClipboardList,
  ChefHat,
  Package,
  Boxes,
  Wheat,
  ArrowLeftRight,
  Truck,
  FileText,
  Wallet,
  Receipt,
  Banknote,
  Scale,
  Users,
  Star,
} from 'lucide-react';
export const NAV_ITEMS = [
  { href: '/dashboard', label: 'داشبورد', icon: LayoutDashboard },
  { href: '/orders', label: 'سفارش‌ها', icon: ClipboardList },
  { href: '/kitchen', label: 'برد آماده‌سازی', icon: ChefHat },
  { href: '/menu', label: 'منو', icon: Utensils },
  { href: '/pos', label: 'صندوق فروش', icon: ShoppingBasket },
  { href: '/tables', label: 'میزها', icon: Armchair },
  { href: '/inventory', label: 'انبار', icon: Package },
  { href: '/customers', label: 'مشتریان', icon: Users },
  { href: '/loyalty', label: 'وفاداری', icon: Star },
  { href: '/finance', label: 'مالی', icon: Wallet },
];
/** Inventory sub-navigation mirrors the tabs; every route re-checks access on the server. */
export const INVENTORY_NAV = [
  { href: '/inventory/ingredients', label: 'مواد اولیه', icon: Wheat },
  { href: '/inventory/stock', label: 'موجودی انبار', icon: Boxes },
  { href: '/inventory/movements', label: 'گردش کالا', icon: ClipboardList },
  { href: '/inventory/adjustments', label: 'انبارگردانی', icon: Package },
  { href: '/inventory/waste', label: 'ضایعات', icon: Package },
  { href: '/inventory/expiry', label: 'هشدارها و انقضا', icon: Package },
  { href: '/inventory/transfers', label: 'انتقال بین شعب', icon: ArrowLeftRight },
  { href: '/inventory/suppliers', label: 'تأمین‌کنندگان', icon: Truck },
  { href: '/inventory/purchase-orders', label: 'سفارش‌های خرید', icon: FileText },
];
/** Finance sub-navigation mirrors the tabs; every route re-checks role access on the server. */
export const FINANCE_NAV = [
  { href: '/finance/payments', label: 'پرداخت‌ها', icon: Banknote },
  { href: '/finance/refunds', label: 'استردادها', icon: Receipt },
  { href: '/finance/cash-registers', label: 'صندوق‌ها', icon: Wallet },
  { href: '/finance/sessions', label: 'شیفت‌های صندوق', icon: ClipboardList },
  { href: '/finance/expenses', label: 'هزینه‌ها', icon: FileText },
  { href: '/finance/reconciliation', label: 'مغایرت‌گیری', icon: Scale },
  { href: '/finance/reports', label: 'گزارش‌ها', icon: FileText },
];
