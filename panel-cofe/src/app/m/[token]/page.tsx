'use client';
import type { PublicMenu } from '@cafe/contracts';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Preview } from '@/components/catalog/Preview';
import { LoadingSkeleton } from '@/components/orders/OrderViews';
export default function Public() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicMenu | null>();
  useEffect(() => {
    const ac = new AbortController();
    setData(undefined);
    fetch('/api/v1/public/menu/' + encodeURIComponent(token), {
      signal: ac.signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => {
        if (!ac.signal.aborted) setData(null);
      });
    return () => ac.abort();
  }, [token]);
  return (
    <main className="ops">
      <div className="ops-wrap ops-main">
        {data === undefined ? (
          <LoadingSkeleton />
        ) : data ? (
          <Preview menu={data} />
        ) : (
          <p>این منو در دسترس نیست. کد میز را بررسی کنید.</p>
        )}
      </div>
    </main>
  );
}
