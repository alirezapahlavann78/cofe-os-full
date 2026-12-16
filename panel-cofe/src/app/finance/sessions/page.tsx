'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { type FinancePageMeta, type Paged, type RegisterSessionView } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { PageHeader, EmptyState } from '@/components/orders/OrderViews';
import { Load, Pager } from '@/components/inventory/UI';
import { FinanceTabs, StatusLabel, Money, ConfirmDialog, FinanceWriteError, toFa } from '@/components/finance/UI';
import { downloadCsv, query, requestId, useFinance, useFinanceWrite } from '@/lib/api/finance';
import { useBranch } from '@/lib/api/inventory';
import { formatDateFa } from '@/lib/i18n';

/** Register shifts list: status, balances, close figures; managers close any shift, staff their own. */
export default function SessionsPage() {
  const { identity, manage } = useCafeRole();
  const { branch } = useBranch(identity);
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [closing, setClosing] = useState<null | RegisterSessionView>(null);
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');

  const list = useFinance<Paged<RegisterSessionView>>(
    'finance/cash-registers/sessions' + query({ branchId: branch?.id, status: status === 'all' ? undefined : status, page, limit: 25 }),
  );
  const write = useFinanceWrite();

  return (
    <>
      <PageHeader title="شیفت‌های صندوق" subtitle="باز و بسته کردن شیفت، تراز انتظار و شمارش" />
      <FinanceTabs />
      <div className="inv-tools">
        <select aria-label="وضعیت شیفت" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="all">همه</option>
          <option value="OPEN">باز</option>
          <option value="CLOSED">بسته</option>
        </select>
        <button className="op-btn" onClick={() => void downloadCsv('finance/cash-registers/sessions/export' + query({ branchId: branch?.id, status: status === 'all' ? undefined : status }), 'cash-transactions.csv')}>
          <Download size={15} /> خروجی گردش صندوق
        </button>
      </div>
      {!list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.data.length ? (
        <EmptyState title="شیفتی ثبت نشده است">
          <Link className="op-btn primary" href="/finance/cash-registers">باز کردن شیفت از صندوق‌ها</Link>
        </EmptyState>
      ) : (
        <section className="surface c-list">
          {list.data.data.map((s) => (
            <div key={s.id} className="c-row spread" style={{ padding: '12px 18px', borderBottom: '1px solid var(--rule)' }}>
              <span className="grow">
                <Link href={'/finance/sessions/' + s.id}>
                  {s.registerName ?? s.registerId} · {s.branchName}
                </Link>
                <small className="block">
                  باز: {formatDateFa(s.openedAt)} · افتتاحیه <Money value={s.openingBalance} />
                  {s.status === 'CLOSED' && s.expectedClosing !== null && (
                    <> · انتظار {s.expectedClosing} / شمارش {s.countedClosing} (مغایرت <Money value={s.discrepancy} />)</>
                  )}
                  · {toFa(s.transactions)} رویداد مالی
                </small>
              </span>
              <span className="c-row">
                <StatusLabel status={s.status} map="session" />
                {(manage || s.openedBy === identity) && s.status === 'OPEN' && (
                  <button className="op-btn danger" onClick={() => { write.reset(); setCounted(''); setNote(''); setClosing(s); }}>بستن شیفت</button>
                )}
              </span>
            </div>
          ))}
          <Pager meta={list.data.meta as FinancePageMeta} onPage={setPage} />
        </section>
      )}

      {closing && (
        <ConfirmDialog
          title={`بستن شیفت ${closing.registerName ?? ''}`}
          message={`موجودی افتتاحیه ${closing.openingBalance}. پس از بستن، شیفت تغییرناپذیر است؛ مغایرت شمارش با سیستم نیازمند یادداشت است.`}
          confirmLabel="بستن شیفت"
          danger
          busy={write.isPending}
          close={() => setClosing(null)}
          onConfirm={() =>
            write.mutate(
              { path: `finance/cash-registers/sessions/${closing.id}/close`, body: { requestId: requestId(), countedCash: counted || '0', note } },
              { onSuccess: () => { setClosing(null); void list.refetch(); } },
            )
          }
        >
          <label>
            موجودی شمارش‌شده
            <input value={counted} required inputMode="decimal" pattern="\d{1,12}(\.\d{1,4})?" placeholder="0.00" onChange={(e) => setCounted(e.target.value)} />
          </label>
          <label>
            یادداشت (الزامی در صورت مغایرت)
            <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </label>
          <FinanceWriteError error={write.error} />
        </ConfirmDialog>
      )}
    </>
  );
}
