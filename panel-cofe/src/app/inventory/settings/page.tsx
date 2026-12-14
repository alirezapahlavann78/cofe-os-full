'use client';
import { useState } from 'react';
import { negativePolicies, type Branch } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Tabs, Load, Dialog, WriteError, Alert, field } from '@/components/inventory/UI';
import { useInventory, useInventoryWrite } from '@/lib/api/inventory';
import { toFa } from '@/lib/i18n';

interface Membership { id: string; role: string; user: { name: string; email: string }; branchAccess: { branchId: string }[] }
export default function InventorySettings() {
  const { manage } = useCafeRole();
  const branches = useInventory<Branch[]>('inventory/branches/all');
  const settings = useInventory<{ negativeStockPolicy: string; expiryAlertDays: number }>('inventory/settings');
  const members = useInventory<Membership[]>('inventory/access');
  const write = useInventoryWrite();
  const [editing, setEditing] = useState<Branch | null | undefined>(undefined);
  const [accessFor, setAccessFor] = useState<Membership | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  if (!manage) {
    return (<><PageHeader title="تنظیمات انبار" /><Tabs /><p className="surface padded c-error" role="status">تنظیمات شعب، سیاست موجودی منفی و دسترسی شعبه‌ها فقط برای مالک یا مدیر کافه در دسترس است.</p></>);
  }
  return (
    <>
      <PageHeader title="تنظیمات و شعبه‌های انبار" subtitle="تعریف شعبه‌ها، سیاست موجودی منفی، مهلت هشدار انقضا و دسترسی اعضا">
        <button className="op-btn primary" onClick={() => { write.reset(); setEditing(null); }}>شعبه جدید</button>
      </PageHeader>
      <Tabs />
      <h2>شعبه‌ها</h2>
      {!branches.isSuccess ? <Load query={branches} /> : !branches.data.length ? (
        <EmptyState title="شعبه‌ای ثبت نشده است"><span>انبار، سفارش‌ها و انتقال‌ها به شعبه وابسته‌اند؛ ابتدا شعبه بسازید.</span></EmptyState>
      ) : (
        <section className="surface inv-table-wrap">
          <table className="ops-table">
            <thead><tr><th>نام</th><th>کد</th><th>واحد پول</th><th>تلفن</th><th>ساعت کاری</th><th>وضعیت</th><th>موجودی‌ها</th><th /></tr></thead>
            <tbody>
              {branches.data.map((b) => (
                <tr key={b.id}>
                  <td><strong>{b.name}</strong><small className="block">{b.address || '—'}</small></td>
                  <td dir="ltr">{b.code}</td><td dir="ltr">{b.currency}</td><td dir="ltr">{b.phone || '—'}</td>
                  <td>{b.openingHours || '—'}</td>
                  <td>{b.isActive ? <span className="inv-badge ok">فعال</span> : <span className="inv-badge">غیرفعال</span>}</td>
                  <td>{toFa(b._count?.stockBalances ?? 0)}</td>
                  <td><button className="op-btn" onClick={() => { write.reset(); setEditing(b); }}>ویرایش</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <h2>سیاست موجودی منفی و هشدار انقضا</h2>
      {!settings.isSuccess ? <Load query={settings} /> : (
        <section className="surface">
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (!confirm('سیاست موجودی منفی روی همه کسرهای انبار اعمال می‌شود. ادامه می‌دهید؟')) return;
              write.mutate({ path: 'inventory/settings', method: 'PUT', body: { negativeStockPolicy: field(f, 'negativeStockPolicy'), expiryAlertDays: Number(field(f, 'expiryAlertDays')) } });
            }}
          >
            <label>
              سیاست موجودی منفی
              <select name="negativeStockPolicy" defaultValue={settings.data.negativeStockPolicy}>
                {Object.entries(negativePolicies).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>
              مهلت هشدار «نزدیک انقضا» (روز)
              <input name="expiryAlertDays" type="number" min={0} max={365} defaultValue={settings.data.expiryAlertDays} />
            </label>
            <p className="full"><small>سیاست پیش‌فرض «جلوگیری» است و همه سیاست‌ها در سرور اعمال می‌شوند؛ رابط کاربری تنها انتخاب را نمایش می‌دهد. مصرف فروش در حالت «فقط با تأیید مدیر» بدون تأیید مدیر مسدود می‌شود.</small></p>
            <WriteError error={write.error} />
            {write.isSuccess && <Alert>تنظیمات ذخیره شد.</Alert>}
            <div className="full"><button className="op-btn primary" type="submit" disabled={write.isPending}>{write.isPending ? 'در حال ذخیره…' : 'ذخیره تنظیمات'}</button></div>
          </form>
        </section>
      )}
      <h2>دسترسی اعضا به شعبه‌ها</h2>
      <p><small>مدیران و مالک به همه شعبه‌ها دسترسی دارند. برای سایر نقش‌ها می‌توانید شعبه‌های مجاز را محدود کنید؛ اگر هیچ شعبه‌ای انتخاب نشود، همه شعبه‌ها قابل مشاهده هستند. اعمال محدودیت در سرور بررسی می‌شود.</small></p>
      {!members.isSuccess ? <Load query={members} /> : (
        <section className="surface inv-table-wrap">
          <table className="ops-table">
            <thead><tr><th>عضو</th><th>نقش</th><th>شعبه‌های محدودشده</th><th /></tr></thead>
            <tbody>
              {members.data.map((m) => (
                <tr key={m.id}>
                  <td>{m.user.name}<small className="block" dir="ltr">{m.user.email}</small></td>
                  <td>{m.role}</td>
                  <td>{m.branchAccess.length ? m.branchAccess.map((a) => (branches.data ?? []).find((b) => b.id === a.branchId)?.name ?? a.branchId).join('، ') : 'همه شعبه‌ها'}</td>
                  <td>{['CAFE_OWNER', 'CAFE_MANAGER'].includes(m.role) ? <small>دسترسی کامل</small> : (
                    <button className="op-btn" onClick={() => { write.reset(); setChosen(m.branchAccess.map((a) => a.branchId)); setAccessFor(m); }}>تنظیم دسترسی</button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {editing !== undefined && (
        <Dialog title={editing ? 'ویرایش شعبه' : 'شعبه جدید'} close={() => setEditing(undefined)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              write.mutate(
                {
                  path: editing ? 'inventory/branches/' + editing.id : 'inventory/branches', method: editing ? 'PUT' : 'POST',
                  body: {
                    name: field(f, 'name'), code: field(f, 'code'), address: field(f, 'address'), phone: field(f, 'phone'),
                    contactName: field(f, 'contactName'), openingHours: field(f, 'openingHours'), currency: field(f, 'currency'), isActive: f.has('isActive'),
                  },
                },
                { onSuccess: () => setEditing(undefined) },
              );
            }}
          >
            <label>نام شعبه<input name="name" required maxLength={100} defaultValue={editing?.name ?? ''} /></label>
            <label>کد شعبه<input name="code" required maxLength={20} dir="ltr" pattern="[A-Za-z0-9_\-]+" defaultValue={editing?.code ?? ''} /></label>
            <label>
              واحد پول
              <select name="currency" defaultValue={editing?.currency ?? 'IRT'}>
                <option value="IRT">تومان</option><option value="IRR">ریال</option><option value="USD">USD</option>
              </select>
            </label>
            <label>تلفن<input name="phone" maxLength={30} dir="ltr" defaultValue={editing?.phone ?? ''} /></label>
            <label>نام رابط<input name="contactName" maxLength={100} defaultValue={editing?.contactName ?? ''} /></label>
            <label>ساعت کاری<input name="openingHours" maxLength={200} defaultValue={editing?.openingHours ?? ''} /></label>
            <label className="full">نشانی<input name="address" maxLength={300} defaultValue={editing?.address ?? ''} /></label>
            <label className="check"><input type="checkbox" name="isActive" defaultChecked={editing ? editing.isActive : true} /> فعال</label>
            <WriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary" disabled={write.isPending}>{write.isPending ? 'در حال ذخیره…' : 'ذخیره'}</button>
              <button type="button" className="op-btn" onClick={() => setEditing(undefined)}>انصراف</button>
            </div>
          </form>
        </Dialog>
      )}
      {accessFor && (
        <Dialog title={`دسترسی ${accessFor.user.name}`} close={() => setAccessFor(null)}>
          <div className="inv-form">
            <fieldset className="full c-row" style={{ border: 0, padding: 0 }}>
              <legend>شعبه‌های مجاز</legend>
              {(branches.data ?? []).map((b) => (
                <label key={b.id} className="check">
                  <input type="checkbox" checked={chosen.includes(b.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, b.id] : chosen.filter((x) => x !== b.id))} />
                  {b.name}
                </label>
              ))}
            </fieldset>
            <WriteError error={write.error} />
            <div className="full c-row">
              <button
                className="op-btn primary"
                disabled={write.isPending}
                onClick={() => {
                  if (!confirm('محدودیت دسترسی شعبه‌ها جایگزین می‌شود. ادامه می‌دهید؟')) return;
                  write.mutate({ path: 'inventory/access', method: 'PUT', body: { membershipId: accessFor.id, branchIds: chosen } }, { onSuccess: () => setAccessFor(null) });
                }}
              >ذخیره دسترسی</button>
              <button className="op-btn" onClick={() => setAccessFor(null)}>انصراف</button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
