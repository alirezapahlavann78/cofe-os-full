'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Plus, Lock, Unlock } from 'lucide-react';
import type { CashRegisterView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Dialog, field } from '@/components/inventory/UI';
import { FinanceTabs, Money, ConfirmDialog, FinanceWriteError } from '@/components/finance/UI';
import { query, requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';
import { useBranch } from '@/lib/api/inventory';

type PagedRegisters = { data: CashRegisterView[] };

/** Registers per branch: managers create/edit; anyone with finance access opens a shift. */
export default function CashRegistersPage() {
  const { identity, manage } = useCafeRole();
  const { branches, branch, query: branchQuery } = useBranch(identity);
  const [editing, setEditing] = useState<undefined | null | CashRegisterView>(undefined);
  const [opening, setOpening] = useState<null | CashRegisterView>(null);
  const [confirmOpen, setConfirmOpen] = useState<null | { registerId: string; name: string; openingBalance: string }>(null);

  const list = useFinance<PagedRegisters>('finance/cash-registers' + query({ branchId: branch?.id }));
  const write = useFinanceWrite();

  return (
    <>
      <PageHeader title="صندوق‌های نقدی" subtitle="صندوق هر شعبه، شیفت باز و تراز نقدی">
        {manage && (
          <button className="op-btn primary" onClick={() => { write.reset(); setEditing(null); }}>
            <Plus size={17} /> صندوق جدید
          </button>
        )}
      </PageHeader>
      <FinanceTabs />
      {branchQuery.isPending ? (
        <Load query={branchQuery} />
      ) : !branches.length ? (
        <EmptyState title="هنوز شعبه‌ای ثبت نشده است" />
      ) : !list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.data.length ? (
        <EmptyState title="صندوقی ثبت نشده است">
          {manage && <button className="op-btn primary" onClick={() => { write.reset(); setEditing(null); }}>ثبت اولین صندوق</button>}
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {list.data.data.map((r) => (
            <div key={r.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <strong>{r.name}</strong> {r.code && <small dir="ltr">({r.code})</small>}
                <small className="block">
                  {r.branchName} · {r.openSession ? <>شیفت باز از {r.openSession.openedAt.slice(0, 10)} · موجودی افتتاحیه <Money value={r.openSession.openingBalance} /></> : 'شیفت باز ندارد'}
                </small>
              </span>
              <span className="c-row">
                {r.openSession ? <span className="pill free">باز</span> : <span className="pill">بسته</span>}
                {!r.isActive && <span className="pill off">غیرفعال</span>}
                {r.openSession ? (
                  <Link className="op-btn" href={'/finance/sessions/' + r.openSession.id}>
                    <Unlock size={15} /> شیفت جاری
                  </Link>
                ) : (
                  <button className="op-btn primary" onClick={() => { write.reset(); setOpening(r); }}>
                    <Lock size={15} /> باز کردن شیفت
                  </button>
                )}
                {manage && <button className="op-btn" onClick={() => { write.reset(); setEditing(r); }}>ویرایش</button>}
              </span>
            </div>
          ))}
        </section>
      )}

      {editing !== undefined && manage && (
        <Dialog title={editing ? 'ویرایش صندوق' : 'صندوق جدید'} close={() => setEditing(undefined)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              write.mutate(
                {
                  path: editing ? 'finance/cash-registers/' + editing.id : 'finance/cash-registers',
                  method: editing ? 'PUT' : 'POST',
                  body: { name: field(f, 'name'), code: field(f, 'code'), branchId: field(f, 'branchId') || branch?.id, isActive: f.has('isActive') },
                },
                { onSuccess: () => setEditing(undefined) },
              );
            }}
          >
            <label>
              نام صندوق
              <input name="name" required maxLength={100} defaultValue={editing?.name ?? ''} />
            </label>
            <label>
              کد
              <input name="code" maxLength={30} dir="ltr" pattern="[A-Za-z0-9_\-]*" defaultValue={editing?.code ?? ''} />
            </label>
            <label className="full">
              شعبه
              <select name="branchId" defaultValue={editing?.branchId ?? branch?.id ?? ''}>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label className="check">
              <input type="checkbox" name="isActive" defaultChecked={editing ? editing.isActive : true} /> فعال
            </label>
            <FinanceWriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary" disabled={write.isPending}>ذخیره</button>
              <button type="button" className="op-btn" onClick={() => setEditing(undefined)}>انصراف</button>
            </div>
          </form>
        </Dialog>
      )}

      {opening && (
        <Dialog title={`باز کردن شیفت — ${opening.name}`} close={() => setOpening(null)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setConfirmOpen({ registerId: opening.id, name: opening.name, openingBalance: field(f, 'openingBalance') });
            }}
          >
            <label className="full">
              موجودی افتتاحیه
              <input name="openingBalance" required inputMode="decimal" pattern="\d{1,12}(\.\d{1,4})?" placeholder="0" defaultValue="0" />
            </label>
            <p className="full">شمارش اولیه پول نقد صندوق در ابتدای شیفت است. فقط یک شیفت باز برای هر صندوق مجاز است.</p>
            <FinanceWriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary">بررسی و تأیید</button>
              <button type="button" className="op-btn" onClick={() => setOpening(null)}>انصراف</button>
            </div>
          </form>
        </Dialog>
      )}

      {confirmOpen && (
        <ConfirmDialog
          title="تأیید باز کردن شیفت"
          message={`شیفت صندوق «${confirmOpen.name}» با موجودی افتتاحیه ${confirmOpen.openingBalance} باز می‌شود. تا زمان بستن شیفت، پرداخت‌های نقدی به همین شیفت ثبت می‌شوند.`}
          confirmLabel="باز کردن شیفت"
          busy={write.isPending}
          close={() => setConfirmOpen(null)}
          onConfirm={() =>
            write.mutate(
              { path: `finance/cash-registers/${confirmOpen.registerId}/open`, body: { requestId: requestId(), openingBalance: confirmOpen.openingBalance } },
              { onSuccess: () => { setConfirmOpen(null); setOpening(null); void list.refetch(); } },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}

    </>
  );
}
