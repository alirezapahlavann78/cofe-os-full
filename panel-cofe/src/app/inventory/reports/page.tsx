'use client';
import { useState } from 'react';
import { wasteReasons } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, BranchPicker, NoBranches } from '@/components/inventory/UI';
import { useInventory, useBranch, query } from '@/lib/api/inventory';
import { formatDateFa, toFa } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';

interface Report {
  generatedAt: string; dateFrom: string | null; dateTo: string | null;
  stockByBranch: { branch: string; ingredient: string; unit: string; quantity: string; inTransit: string; avgCost: string }[];
  valuation: { branchId: string; name: string; ingredients: number; quantity: string; value: string; costCoverage: number }[];
  consumptionByIngredient: { name: string; quantity: string }[];
  consumptionByProduct: { name: string; quantity: string }[];
  consumptionByBranch: { name: string; quantity: string }[];
  consumptionValue: string;
  wasteByIngredient: { name: string; quantity: string; count: number }[];
  wasteByReason: { name: string; quantity: string; count: number }[];
  purchaseBySupplier: { name: string; lines: number; value: string }[];
  recipeCosts: { id: string; product: string; variant: string | null; version: number; cost: string; price: string; currency: string; estimatedMargin: string | null; lines: number }[];
  notes: string[];
}
function Bars({ rows, unit }: { rows: { name: string; quantity: string }[]; unit?: string }) {
  const max = Math.max(...rows.map((r) => Number(r.quantity)), 0.0001);
  if (!rows.length) return <p className="padded"><small>داده‌ای در این بازه ثبت نشده است.</small></p>;
  return (
    <ul className="c-list">
      {rows.slice(0, 12).map((r) => (
        <li key={r.name} style={{ padding: '10px 18px', borderBottom: '1px solid var(--rule)' }}>
          <div className="c-row spread"><strong>{r.name}</strong><bdi dir="ltr">{toFa(r.quantity)} {unit ?? ''}</bdi></div>
          <div style={{ height: 6, background: '#f3ece4', borderRadius: 6, marginTop: 6 }}><div style={{ width: `${(Number(r.quantity) / max) * 100}%`, height: '100%', background: 'var(--accent, #cf6738)', borderRadius: 6 }} /></div>
        </li>
      ))}
    </ul>
  );
}
export default function ReportsPage() {
  const { identity, manage } = useCafeRole();
  const { branches, branch, query: branchQuery } = useBranch(identity);
  const [dateFrom, setFrom] = useState(''), [dateTo, setTo] = useState('');
  const report = useInventory<Report>(manage ? 'inventory/reports' + query({ branchId: branch?.id, dateFrom, dateTo }) : null);
  const r = report.data;
  return (
    <>
      <PageHeader title="گزارش‌های انبار" subtitle="موجودی و ارزش‌گذاری، مصرف، ضایعات، خرید و بهای دستور پخت — از داده ثبت‌شده سرور">
        <BranchPicker />
      </PageHeader>
      <Tabs />
      {!manage ? (
        <p className="surface padded c-error" role="status">مشاهده گزارش‌های انبار فقط برای مالک یا مدیر کافه مجاز است.</p>
      ) : branchQuery.isPending ? <Load query={branchQuery} /> : !branches.length ? <NoBranches /> : (
        <>
          <div className="inv-tools">
            <label>از تاریخ<input type="date" value={dateFrom} onChange={(e) => setFrom(e.target.value)} /></label>
            <label>تا تاریخ<input type="date" value={dateTo} onChange={(e) => setTo(e.target.value)} /></label>
            <button className="op-btn" onClick={() => { setFrom(''); setTo(''); }}>حذف بازه تاریخ</button>
          </div>
          {!report.isSuccess ? <Load query={report} /> : (
            <>
              <p className="surface padded" role="note">
                {r!.notes.map((n) => <small key={n} className="block">{n}</small>)}
                <small className="block">تولید: {formatDateFa(r!.generatedAt)} {r!.dateFrom ? `· از ${r!.dateFrom}` : ''} {r!.dateTo ? `· تا ${r!.dateTo}` : ''}</small>
              </p>
              <div className="inv-grid">
                {r!.valuation.map((v) => (
                  <div key={v.branchId} className="surface inv-card">
                    <small>ارزش موجودی · {v.name}</small>
                    <b>{formatMoney(v.value, branch?.currency)}</b>
                    <small>{toFa(v.ingredients)} ماده · پوشش بهای ثبت‌شده {toFa(v.costCoverage)}٪</small>
                  </div>
                ))}
                <div className="surface inv-card">
                  <small>ارزش مصرف ثبت‌شده</small>
                  <b>{formatMoney(r!.consumptionValue, branch?.currency)}</b>
                  <small>در بازه انتخابی</small>
                </div>
              </div>
              <div className="inv-grid">
                <section className="surface">
                  <div className="panel-title"><h2>مصرف بر اساس ماده</h2></div>
                  <Bars rows={r!.consumptionByIngredient} />
                </section>
                <section className="surface">
                  <div className="panel-title"><h2>مصرف بر اساس محصول</h2></div>
                  <Bars rows={r!.consumptionByProduct} />
                </section>
                <section className="surface">
                  <div className="panel-title"><h2>مصرف بر اساس شعبه</h2></div>
                  <Bars rows={r!.consumptionByBranch} />
                </section>
                <section className="surface">
                  <div className="panel-title"><h2>ضایعات بر اساس ماده</h2></div>
                  <Bars rows={r!.wasteByIngredient} />
                </section>
              </div>
              <section className="surface">
                <div className="panel-title"><h2>ضایعات بر اساس دلیل</h2></div>
                {!r!.wasteByReason.length ? <p className="padded"><small>ضایعاتی در این بازه ثبت نشده است.</small></p> : (
                  <div className="inv-table-wrap">
                    <table className="ops-table">
                      <thead><tr><th>دلیل</th><th>مجموع مقدار (واحد پایه)</th><th>تعداد</th></tr></thead>
                      <tbody>
                        {r!.wasteByReason.map((w) => <tr key={w.name}><td>{wasteReasons[w.name] ?? w.name}</td><td dir="ltr">{toFa(w.quantity)}</td><td>{toFa(w.count)}</td></tr>)}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
              <section className="surface">
                <div className="panel-title"><h2>خرید بر اساس تأمین‌کننده</h2></div>
                {!r!.purchaseBySupplier.length ? <p className="padded"><small>دریافت خریدی در این بازه ثبت نشده است.</small></p> : (
                  <div className="inv-table-wrap">
                    <table className="ops-table">
                      <thead><tr><th>تأمین‌کننده</th><th>ردیف دریافت</th><th>ارزش تقریبی</th></tr></thead>
                      <tbody>
                        {r!.purchaseBySupplier.map((p) => <tr key={p.name}><td>{p.name}</td><td>{toFa(p.lines)}</td><td>{formatMoney(p.value, branch?.currency)}</td></tr>)}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
              <section className="surface">
                <div className="panel-title"><h2>بهای دستور پخت فعال</h2></div>
                {!r!.recipeCosts.length ? <EmptyState title="دستور پخت فعالی وجود ندارد" /> : (
                  <div className="inv-table-wrap">
                    <table className="ops-table">
                      <thead><tr><th>محصول</th><th>نسخه</th><th>بهای تخمینی</th><th>قیمت</th><th>سهم بهای مواد از قیمت</th></tr></thead>
                      <tbody>
                        {r!.recipeCosts.map((c) => (
                          <tr key={c.id}>
                            <td>{c.product}{c.variant ? ' · ' + c.variant : ''}</td><td>{toFa(c.version)}</td>
                            <td>{Number(c.cost) > 0 ? formatMoney(c.cost, c.currency) : 'نامشخص'}</td>
                            <td>{Number(c.price) > 0 ? formatMoney(c.price, c.currency) : 'ثبت نشده'}</td>
                            <td>{c.estimatedMargin ? `${toFa(c.estimatedMargin)}٪` : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
              <section className="surface">
                <div className="panel-title"><h2>موجودی تفکیکی شعبه‌ها</h2></div>
                {!r!.stockByBranch.length ? <EmptyState title="موجودی ثبت نشده است" /> : (
                  <div className="inv-table-wrap">
                    <table className="ops-table">
                      <thead><tr><th>شعبه</th><th>ماده</th><th>موجودی</th><th>در مسیر</th><th>میانگین بها</th></tr></thead>
                      <tbody>
                        {r!.stockByBranch.map((s, idx) => (
                          <tr key={idx}><td>{s.branch}</td><td>{s.ingredient}</td><td dir="ltr">{toFa(s.quantity)} {s.unit}</td><td dir="ltr">{toFa(s.inTransit)}</td><td>{Number(s.avgCost) > 0 ? formatMoney(s.avgCost, branch?.currency) : 'نامشخص'}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}
    </>
  );
}
