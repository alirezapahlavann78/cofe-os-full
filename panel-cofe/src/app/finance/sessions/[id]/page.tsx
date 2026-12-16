'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import { cashKindLabels, type RegisterSessionView, type CashTransactionView } from '@cafe/contracts';
import { PageHeader } from '@/components/orders/OrderViews';
import { Load, Dialog, field } from '@/components/inventory/UI';
import { FinanceTabs, StatusLabel, Money, ConfirmDialog, FinanceWriteError, KV, toFa } from '@/components/finance/UI';
import { requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';
import { formatDateFa } from '@/lib/i18n';

type SessionDetail = RegisterSessionView & { history: CashTransactionView[] };

/** One shift: opening/closing figures and the full append-only transaction history. */
export default function SessionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const session = useFinance<SessionDetail>('finance/cash-registers/sessions/' + id);
  const write = useFinanceWrite();
  const [adding, setAdding] = useState<null | { kind: string; direction: string; amount: string; note: string }>(null);
  const [toConfirm, setToConfirm] = useState<null | { kind: string; direction: string; amount: string; note: string }>(null);

  return (
    <>
      <PageHeader
        title={<>شیفت <bdi dir="ltr">#{id.slice(-8)}</bdi></>}
        subtitle={session.data ? `${session.data.registerName ?? ''} · ${session.data.branchName ?? ''}` : undefined}
      >
        <Link className="op-btn" href="/finance/sessions">بازگشت</Link>
      </PageHeader>
      <FinanceTabs />
      {!session.isSuccess ? (
        <Load query={session} />
      ) : (
        <>
          <div className="detail-grid">
            <section className="surface padded">
              <h2>تراز شیفت</h2>
              <KV label="وضعیت"><StatusLabel status={session.data.status} map="session" /></KV>
              <KV label="افتتاحیه"><Money value={session.data.openingBalance} /></KV>
              <KV label="باز کرده">{session.data.openedByName ?? session.data.openedBy} · {formatDateFa(session.data.openedAt)}</KV>
              {session.data.status === 'CLOSED' && (
                <>
                  <KV label="بسته توسط">{session.data.closedBy ?? '—'} · {session.data.closedAt ? formatDateFa(session.data.closedAt) : ''}</KV>
                  <KV label="انتظار سیستم"><Money value={session.data.expectedClosing} /></KV>
                  <KV label="شمارش شده"><Money value={session.data.countedClosing} /></KV>
                  <KV label="مغایرت">
                    <b>
                      <Money value={session.data.discrepancy} />
                    </b>
                  </KV>
                  {session.data.closeNote && <KV label="یادداشت بستن">{session.data.closeNote}</KV>}
                </>
              )}
              <KV label="تعداد رویدادها">{toFa(session.data.history.length)}</KV>
            </section>
            <section className="surface padded">
              <h2>عملیات</h2>
              {session.data.status === 'OPEN' ? (
                <>
                  <p>ثبت اصلاحیه دستی (واریز/برداشت) روی این شیفت. مدیر به همه شیفت‌ها دسترسی دارد؛ کارمند فقط به شیفتی که خودش باز کرده.</p>
                  <div className="c-row">
                    <button className="op-btn primary" onClick={() => { write.reset(); setAdding({ kind: 'MANUAL_IN', direction: 'INFLOW', amount: '', note: '' }); }}>
                      <Plus size={16} /> اصلاحیه دستی
                    </button>
                  </div>
                </>
              ) : (
                <p>شیفت بسته شده و تغییرناپذیر است. اصلاح بعدی باید به‌صورت اصلاحیه در شیفت جدید ثبت شود.</p>
              )}
            </section>
          </div>

          <section className="surface padded" style={{ marginTop: 16 }}>
            <h2>گردش مالی شیفت</h2>
            {!session.data.history.length ? (
              <p>رویدادی در این شیفت ثبت نشده است.</p>
            ) : (
              <table>
                <thead>
                  <tr><th>نوع</th><th>جهت</th><th>مبلغ</th><th>مرجع</th><th>ثبت‌کننده</th><th>زمان</th></tr>
                </thead>
                <tbody>
                  {session.data.history.map((t) => (
                    <tr key={t.id}>
                      <td>{cashKindLabels[t.kind as keyof typeof cashKindLabels] ?? t.kind}</td>
                      <td>{t.direction === 'INFLOW' ? 'واریز' : 'برداشت'}</td>
                      <td><Money value={t.amount} /></td>
                      <td>
                        {t.paymentId ? <Link href={'/finance/payments/' + t.paymentId}>پرداخت</Link>
                          : t.expenseId ? <Link href={'/finance/expenses/' + t.expenseId}>هزینه</Link>
                          : t.refundId ? <Link href={'/finance/refunds/' + t.refundId}>استرداد</Link>
                          : t.note || '—'}
                      </td>
                      <td>{t.createdByName ?? t.createdBy}</td>
                      <td>{formatDateFa(t.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}

      {adding && (
        <Dialog title="اصلاحیه دستی صندوق" close={() => setAdding(null)}>
          <form
            className="inv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              setToConfirm({
                kind: field(f, 'kind'),
                direction: field(f, 'direction'),
                amount: field(f, 'amount'),
                note: field(f, 'note'),
              });
            }}
          >
            <label>
              نوع
              <select name="kind" defaultValue={adding.kind}>
                <option value="MANUAL_IN">واریز دستی</option>
                <option value="MANUAL_OUT">برداشت دستی</option>
                <option value="ADJUSTMENT">اصلاحیه صندوق</option>
              </select>
            </label>
            <label>
              جهت (برای اصلاحیه)
              <select name="direction" defaultValue={adding.direction}>
                <option value="INFLOW">واریز به صندوق</option>
                <option value="OUTFLOW">برداشت از صندوق</option>
              </select>
            </label>
            <label>
              مبلغ
              <input name="amount" required inputMode="decimal" pattern="\d{1,9}(\.\d{1,4})?" placeholder="0.00" defaultValue={adding.amount} />
            </label>
            <label className="full">
              یادداشت (برای اصلاحیه الزامی)
              <input name="note" maxLength={500} defaultValue={adding.note} />
            </label>
            <FinanceWriteError error={write.error} />
            <div className="full c-row">
              <button type="submit" className="op-btn primary">بررسی و تأیید</button>
              <button type="button" className="op-btn" onClick={() => setAdding(null)}>انصراف</button>
            </div>
          </form>
        </Dialog>
      )}

      {toConfirm && (
        <ConfirmDialog
          title="تأیید اصلاحیه صندوق"
          message={`${toConfirm.kind === 'MANUAL_IN' ? 'واریز' : toConfirm.kind === 'MANUAL_OUT' ? 'برداشت' : 'اصلاحیه'} ${toConfirm.amount} روی شیفت ${session.data?.registerName ?? ''} ثبت می‌شود؛ سند قابل حذف نیست.`}
          confirmLabel="ثبت اصلاحیه"
          busy={write.isPending}
          close={() => setToConfirm(null)}
          onConfirm={() =>
            write.mutate(
              { path: `finance/cash-registers/sessions/${id}/transactions`, body: { requestId: requestId(), ...toConfirm } },
              { onSuccess: () => { setToConfirm(null); setAdding(null); void session.refetch(); } },
            )
          }
        >
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </>
  );
}
