'use client';
import Link from 'next/link';
import { AlertTriangle, Boxes, Package, TrendingDown, ArrowUpLeft } from 'lucide-react';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, BranchPicker, NoBranches } from '@/components/inventory/UI';
import { useInventory, useBranch, query } from '@/lib/api/inventory';
import { alertTypes, movementTypes, negativePolicies, type InventoryAlert, type Movement, type Paged, type StockResponse } from '@cafe/contracts';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';

// The branch comes from the session-scoped selector; the backend re-validates access on every request.

export default function InventoryOverview() {
  const { identity, manage } = useCafeRole();
  const { branches, branch, query: branchQuery } = useBranch(identity);
  const stock = useInventory<StockResponse>('inventory/stock' + query({ branchId: branch?.id, limit: 1 }));
  const alerts = useInventory<{ data: InventoryAlert[]; counts: Record<string, number> }>('inventory/alerts' + query({ branchId: branch?.id, state: 'open' }));
  const movements = useInventory<Paged<Movement>>('inventory/movements' + query({ branchId: branch?.id, limit: 6 }));
  const settings = useInventory<{ negativeStockPolicy: string; expiryAlertDays: number }>('inventory/settings');
  const loading = branchQuery.isPending || stock.isPending || alerts.isPending || movements.isPending;
  const failed = branchQuery.isError || stock.isError || alerts.isError || movements.isError;
  return (
    <>
      <PageHeader title="انبار" subtitle="موجودی، هشدارها و گردش کالای شعبه‌های کافه">
        <BranchPicker />
      </PageHeader>
      <Tabs />
      {branchQuery.isPending ? (
        <Load query={branchQuery} />
      ) : failed ? (
        <Load query={{ isError: true, refetch: () => { void branchQuery.refetch(); void stock.refetch(); void alerts.refetch(); void movements.refetch(); } }} />
      ) : !branches.length ? (
        <NoBranches />
      ) : loading ? (
        <Load query={{ isError: false, refetch: () => undefined }} />
      ) : (
        <>
          <div className="inv-grid">
            <div className="surface inv-card">
              <small>ارزش موجودی (تقریبی)</small>
              <b>{formatMoney(stock.data!.totals.value, branch?.currency)}</b>
              <small>بر پایه میانگین بهای ثبت‌شده؛ برای مواد بدون بهای خرید کامل نیست.</small>
            </div>
            <Link href="/inventory/stock?stock=low" className="surface inv-card">
              <small><TrendingDown size={15} /> موجودی کم</small>
              <b>{toFa(stock.data!.totals.low)}</b>
              <small>زیر حداقل تعیین‌شده</small>
            </Link>
            <Link href="/inventory/stock?stock=out" className="surface inv-card">
              <small><Boxes size={15} /> اتمام موجودی</small>
              <b>{toFa(stock.data!.totals.out)}</b>
              <small>موجودی صفر یا منفی</small>
            </Link>
            <Link href="/inventory/expiry" className="surface inv-card">
              <small><AlertTriangle size={15} /> انقضا</small>
              <b>{toFa(stock.data!.totals.expired + stock.data!.totals.expiring)}</b>
              <small>{toFa(stock.data!.totals.expired)} منقضی · {toFa(stock.data!.totals.expiring)} نزدیک انقضا</small>
            </Link>
          </div>
          <section className="surface">
            <div className="panel-title">
              <h2>هشدارهای باز</h2>
              <Link href="/inventory/expiry">همه هشدارها <ArrowUpLeft size={16} /></Link>
            </div>
            {!alerts.data!.data.length ? (
              <EmptyState title="هشدار بازی وجود ندارد">
                <span>هشدارها با دکمه «بررسی مجدد» در صفحه هشدارها به‌روزرسانی می‌شوند.</span>
              </EmptyState>
            ) : (
              <ul className="c-list">
                {alerts.data!.data.slice(0, 6).map((a) => (
                  <li key={a.id} className="c-row spread">
                    <span className="c-row">
                      <span className={`inv-badge ${a.severity}`}>{a.severity}</span>
                      <strong>{a.title}</strong>
                    </span>
                    <small>{alertTypes[a.type] ?? a.type} · {a.branch.name}</small>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="surface">
            <div className="panel-title">
              <h2>آخرین گردش‌های کالا</h2>
              <Link href="/inventory/movements">همه گردش‌ها <ArrowUpLeft size={16} /></Link>
            </div>
            {!movements.data!.data.length ? (
              <EmptyState title="هنوز گردشی ثبت نشده است">
                <Link className="op-btn primary" href="/inventory/adjustments">
                  ثبت موجودی افتتاحیه
                </Link>
              </EmptyState>
            ) : (
              <div className="inv-table-wrap">
                <table className="ops-table">
                  <thead>
                    <tr>
                      <th>نوع</th>
                      <th>ماده اولیه</th>
                      <th>شعبه</th>
                      <th>مقدار</th>
                      <th>مانده</th>
                      <th>زمان</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.data!.data.map((m) => (
                      <tr key={m.id}>
                        <td><span className="inv-badge">{movementTypes[m.type] ?? m.type}</span></td>
                        <td>{m.ingredient.name}</td>
                        <td>{m.branch.name}</td>
                        <td dir="ltr">{toFa(m.quantity)} {m.ingredient.baseUnit}</td>
                        <td dir="ltr">{toFa(m.balanceAfter)}</td>
                        <td>{formatDateFa(m.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="surface inv-kv">
            <div>
              <small>شعبه‌های فعال</small>
              <dd>{toFa(branches.length)} شعبه</dd>
            </div>
            <div>
              <small>سیاست موجودی منفی</small>
              <dd>{negativePolicies[settings.data?.negativeStockPolicy ?? 'BLOCK']}</dd>
            </div>
            <div>
              <small>مهلت هشدار انقضا</small>
              <dd>{toFa(settings.data?.expiryAlertDays ?? 3)} روز</dd>
            </div>
            {manage && (
              <div>
                <small>دسترسی سریع</small>
                <dd>
                  <Link href="/inventory/settings">تنظیمات شعب و سیاست‌ها</Link>
                </dd>
              </div>
            )}
          </section>
          <p className="c-row"><Package size={15} /> <small>ارقام این صفحه فقط از داده‌های ثبت‌شده در سرور محاسبه می‌شوند.</small></p>
        </>
      )}
    </>
  );
}
