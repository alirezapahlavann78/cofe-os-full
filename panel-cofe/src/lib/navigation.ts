import { Utensils, ShoppingBasket, Armchair, LayoutDashboard, ClipboardList, ChefHat } from 'lucide-react';
export const NAV_ITEMS = [
  { href: '/dashboard', label: 'داشبورد', icon: LayoutDashboard },
  { href: '/orders', label: 'سفارش‌ها', icon: ClipboardList },
  { href: '/kitchen', label: 'برد آماده‌سازی', icon: ChefHat },
  { href: '/menu', label: 'منو', icon: Utensils },
  { href: '/pos', label: 'صندوق فروش', icon: ShoppingBasket },
  { href: '/tables', label: 'میزها', icon: Armchair },
];
