import type { LucideIcon } from 'lucide-react';
import {
  ClipboardList,
  ShoppingBasket,
  LayoutGrid,
  Warehouse,
  Users,
  Megaphone,
  Files,
  BarChart3,
  UsersIcon,
  Settings,
} from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  enabled: boolean;
  exact?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'داشبورد', href: '/dashboard', icon: LayoutGrid, enabled: true, exact: true },
  { id: 'orders', label: 'سفارشات', href: '/orders', icon: ShoppingBasket, enabled: true },
  { id: 'menu', label: 'منو', href: '/menu', icon: ClipboardList, enabled: false },
  { id: 'inventory', label: 'موجودی', href: '/inventory', icon: Warehouse, enabled: false },
  { id: 'customers', label: 'مشتریان', href: '/customers', icon: Users, enabled: false },
  { id: 'marketing', label: 'واشناس', href: '/marketing', icon: Megaphone, enabled: false },
  { id: 'content', label: 'محتوا', href: '/content', icon: Files, enabled: false },
  { id: 'analytics', label: 'تحلیلات', href: '/analytics', icon: BarChart3, enabled: false },
  { id: 'staff', label: 'پرسنل', href: '/staff', icon: UsersIcon, enabled: false },
  { id: 'cafe', label: 'کافه', href: '/cafe', icon: Settings, enabled: false },
  { id: 'settings', label: 'تنظیمات', href: '/settings', icon: Settings, enabled: false },
];
