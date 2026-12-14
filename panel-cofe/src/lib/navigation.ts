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
} from 'lucide-react';
export const NAV_ITEMS = [
  { href: '/dashboard', label: 'داشبورد', icon: LayoutDashboard },
  { href: '/orders', label: 'سفارش‌ها', icon: ClipboardList },
  { href: '/kitchen', label: 'برد آماده‌سازی', icon: ChefHat },
  { href: '/menu', label: 'منو', icon: Utensils },
  { href: '/pos', label: 'صندوق فروش', icon: ShoppingBasket },
  { href: '/tables', label: 'میزها', icon: Armchair },
  { href: '/inventory', label: 'انبار', icon: Package },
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
