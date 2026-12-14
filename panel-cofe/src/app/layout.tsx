import '@fontsource-variable/vazirmatn';
import type { Metadata } from 'next';
import './globals.css';
import './operations.css';
import './catalog.css';
import { SessionGate } from '@/components/auth/SessionGate';

export const metadata: Metadata = {
  title: 'پنل کافه',
  description: 'پنل مدیریت سفارشات کافه',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        <SessionGate>{children}</SessionGate>
      </body>
    </html>
  );
}
