'use client';
import type { PublicMenu } from '@cafe/contracts';
import { useRead } from '@/lib/api/catalog';
import { Load, Tabs } from '@/components/catalog/UI';
import { Preview } from '@/components/catalog/Preview';
import { PageHeader } from '@/components/orders/OrderViews';
export default function Menu() {
  const query = useRead<PublicMenu>('menu/preview');
  return (
    <>
      <PageHeader title="منوی کافه" subtitle="پیش‌نمایش منوی عمومی و مدیریت محصولات" />
      <Tabs />
      {query.isSuccess ? <Preview menu={query.data} /> : <Load query={query} />}
    </>
  );
}
