'use client';
import { useState } from 'react';
import { PAYMENT_METHODS, paymentMethodLabels, type FinanceSettingsView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader } from '@/components/orders/OrderViews';
import { Load } from '@/components/inventory/UI';
import { FinanceTabs, ConfirmDialog, FinanceWriteError } from '@/components/finance/UI';
import { useFinance, useFinanceWrite } from '@/lib/api/finance';
import { formatDateFa } from '@/lib/i18n';

/** Finance settings: configurable expense categories (managers) + documented money rules. */
export default function FinanceSettingsPage() {
  const { manage } = useCafeRole();
  const settings = useFinance<FinanceSettingsView>('finance/settings');
  const write = useFinanceWrite();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [newCategory, setNewCategory] = useState('');

  const categories = draft ?? settings.data?.categories ?? [];

  return (
    <>
      <PageHeader title="تنظیمات مالی" subtitle="دسته‌های هزینه و قواعد پولی این کافه" />
      <FinanceTabs />
      {!settings.isSuccess ? (
        <Load query={settings} />
      ) : (
        <div className="detail-grid">
          <section className="surface padded">
            <h2>دسته‌های هزینه {manage && <small>(قابل ویرایش توسط مدیر)</small>}</h2>
            {settings.data.updatedAt && <p className="small">آخرین ویرایش: {formatDateFa(settings.data.updatedAt)}</p>}
            <ul>
              {categories.map((c) => (
                <li key={c} className="c-row" style={{ justifyContent: 'space-between', padding: '4px 0' }}>
                  <span>{c}</span>
                  {manage && draft !== null && (
                    <button className="op-btn" aria-label={`حذف ${c}`} onClick={() => setDraft(categories.filter((x) => x !== c))}>حذف</button>
                  )}
                </li>
              ))}
            </ul>
            {manage && draft === null && (
              <button className="op-btn" onClick={() => setDraft([...settings.data.categories])}>ویرایش دسته‌ها</button>
            )}
            {manage && draft !== null && (
              <form
                className="inv-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  setDraft([...categories, newCategory.trim().toUpperCase()]);
                  setNewCategory('');
                }}
              >
                <label className="full">
                  دسته جدید
                  <input value={newCategory} maxLength={50} onChange={(e) => setNewCategory(e.target.value)} placeholder="مثلاً BILLS" />
                </label>
                <div className="full c-row">
                  <button type="submit" className="op-btn">افزودن</button>
                  <button type="button" className="op-btn primary" onClick={() => setConfirming(true)}>ذخیره فهرست</button>
                  <button type="button" className="op-btn" onClick={() => { setDraft(null); setNewCategory(''); }}>انصراف</button>
                </div>
              </form>
            )}
          </section>

          <section className="surface padded">
            <h2>روش‌های پرداخت فعال</h2>
            <div className="c-row" style={{ flexWrap: 'wrap' }}>
              {PAYMENT_METHODS.map((m) => <span key={m} className="pill">{paymentMethodLabels[m] ?? m}</span>)}
            </div>
            <h2 style={{ marginTop: 16 }}>قواعد پولی</h2>
            <ul>
              <li>مبالغ با اعشار دو رقمی و بدون محاسبه شناور (float) در بک‌اند ثبت می‌شوند.</li>
              <li>هر مبلغ در ارز خودش ثبت می‌شود؛ تبدیل ارز خودکار وجود ندارد.</li>
              <li>پرداخت بیش از باقی‌مانده سفارش مسدود است (OVERPAYMENT).</li>
              <li>پرداخت نقدی فقط با شیفت صندوق باز ثبت می‌شود.</li>
              <li>اسناد مالی (پرداخت، استرداد، گردش صندوق، مغایرت) تغییرناپذیرند؛ اصلاح با سند جدید انجام می‌شود.</li>
              <li>وضعیت پرداخت سفارش فقط از محاسبه بک‌اند به‌روز می‌شود؛ کلاینت هرگز «پرداخت‌شده» را دستی تنظیم نمی‌کند.</li>
            </ul>
            <h2 style={{ marginTop: 16 }}>دسترسی‌ها</h2>
            <ul>
              <li>مالک: همه دسترسی‌های مالی.</li>
              <li>مدیر: عملیات، تأیید هزینه/استرداد، بستن شیفت، گزارش‌ها.</li>
              <li>کارمند: ثبت پرداخت و هزینه، باز کردن و اصلاح شیفت خودش.</li>
              <li>باریستا: بدون دسترسی مالی (سمت سرور بررسی می‌شود).</li>
            </ul>
          </section>
        </div>
      )}

      {confirming && (
        <ConfirmDialog
          title="ذخیره دسته‌های هزینه"
          message={`فهرست ${categories.length} دسته هزینه جایگزین فهرست فعلی می‌شود. هزینه‌های ثبت‌شده قبلی حذف نمی‌شوند.`}
          confirmLabel="ذخیره"
          busy={write.isPending}
          close={() => setConfirming(false)}
          onConfirm={() =>
            write.mutate(
              { path: 'finance/settings', method: 'PUT', body: { categories } },
              { onSuccess: () => { setConfirming(false); setDraft(null); void settings.refetch(); } },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </>
  );
}
