'use client';
import { useState, useRef } from 'react';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import { Armchair, QrCode, UsersRound } from 'lucide-react';
import type { CafeTable } from '@cafe/contracts';
import { useCafeRole } from '@/components/auth/SessionGate';
import { useRead, useWrite, message } from '@/lib/api/catalog';
import { Load, Dialog, Field, Save, text, named } from '@/components/catalog/UI';
import { EmptyState, PageHeader } from '@/components/orders/OrderViews';
import { toFa } from '@/lib/i18n';
function QR({ table, close }: { table: CafeTable; close: () => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const write = useWrite<{ token: string | null }>();
  const url = location.origin + '/m/' + table.token;
  function change(issue: boolean) {
    if (table.token && !confirm('کد فعلی دیگر قابل استفاده نخواهد بود. ادامه می‌دهید؟')) return;
    write.mutate({ path: `tables/${table.id}/qr`, body: { issue } });
  }
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(ref.current!)], { type: 'image/svg+xml' }),
    );
    a.download = 'menu-' + table.name + '.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <Dialog title={'منوی QR · ' + table.name} close={close}>
      <div className="stack items-center">
        {table.token ? (
          <>
            <QRCodeSVG ref={ref} value={url} size={220} marginSize={4} />
            <a target="_blank" rel="noreferrer" href={url}>
              مشاهده منوی عمومی
            </a>
            <button className="op-btn primary" onClick={download}>
              دانلود QR
            </button>
          </>
        ) : (
          <p>برای نمایش منوی عمومی این میز یک کد بسازید.</p>
        )}
        <div className="c-row">
          <button className="op-btn" disabled={write.isPending} onClick={() => change(true)}>
            {table.token ? 'تعویض کد' : 'ساخت QR'}
          </button>
          {table.token && (
            <button className="op-btn danger" disabled={write.isPending} onClick={() => change(false)}>
              لغو کد
            </button>
          )}
        </div>
        {write.error && <p role="alert">{message(write.error)}</p>}
      </div>
    </Dialog>
  );
}
export default function Tables() {
  const { manage } = useCafeRole();
  const list = useRead<CafeTable[]>('tables', true, 10000);
  const write = useWrite();
  const [edit, setEdit] = useState<CafeTable | null>(),
    [qr, setQr] = useState('');
  const selected = list.data?.find((t) => t.id === qr);
  return (
    <>
      <PageHeader title="میزهای کافه" subtitle="ظرفیت، وضعیت سرویس و کد منوی هر میز">
        {manage && (
          <button
            className="op-btn primary"
            onClick={() => {
              write.reset();
              setEdit(null);
            }}
          >
            میز جدید
          </button>
        )}
      </PageHeader>
      {!list.isSuccess ? (
        <Load query={list} />
      ) : !list.data.length ? (
        <EmptyState title="هنوز میزی ثبت نشده است" />
      ) : (
        <div className="tiles">
          {list.data.map((t) => {
            const order = t.orders[0];
            return (
              <section className="surface padded stack" key={t.id}>
                <div className="c-row spread">
                  <Armchair size={26} />
                  <span className={'pill ' + (!order && t.isActive ? 'free' : '')}>
                    {!t.isActive ? 'غیرفعال' : order ? 'در سرویس' : 'آزاد'}
                  </span>
                </div>
                <h2>{t.name}</h2>
                <div className="c-row">
                  <UsersRound size={17} />
                  {toFa(t.capacity)} نفر · {t.section || 'سالن'}
                </div>
                <p>{t.description}</p>
                {order ? (
                  <Link className="op-btn primary" href={'/orders/' + order.id}>
                    مشاهده سفارش
                  </Link>
                ) : (
                  t.isActive && (
                    <Link className="op-btn primary" href={'/pos?table=' + t.id}>
                      ثبت سفارش میز
                    </Link>
                  )
                )}
                {manage && (
                  <div className="c-row spread">
                    <button
                      onClick={() => {
                        write.reset();
                        setEdit(t);
                      }}
                    >
                      ویرایش
                    </button>
                    {t.isActive && (
                      <button className="op-btn" onClick={() => setQr(t.id)}>
                        <QrCode size={16} />
                        کد QR
                      </button>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
      {selected && <QR table={selected} close={() => setQr('')} />}
      {edit !== undefined && (
        <Dialog title="مشخصات میز" close={() => setEdit(undefined)}>
          <form
            className="catalog stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                edit?.isActive &&
                !f.has('active') &&
                !confirm('با غیرفعال کردن میز، کد آن لغو می‌شود. ادامه می‌دهید؟')
              )
                return;
              write.mutate(
                {
                  path: edit ? 'tables/' + edit.id : 'tables',
                  method: edit ? 'PUT' : 'POST',
                  body: {
                    ...named(f),
                    section: text(f, 'section'),
                    capacity: Number(f.get('capacity')),
                    description: text(f, 'description'),
                    isActive: f.has('active'),
                  },
                },
                { onSuccess: () => setEdit(undefined) },
              );
            }}
          >
            <div className="c-fields">
              <Field name="name" label="نام یا شماره میز" required value={edit?.name} />
              <Field name="section" label="بخش یا طبقه" max={80} value={edit?.section} />
              <Field
                name="capacity"
                type="number"
                label="ظرفیت"
                min={1}
                max={1000}
                value={edit?.capacity ?? 2}
              />
              <Field name="sortOrder" type="number" label="ترتیب" value={edit?.sortOrder} />
            </div>
            <Field name="description" label="توضیحات" max={1000} type="textarea" value={edit?.description} />
            <Field name="active" label="فعال" type="checkbox" value={edit?.isActive ?? true} />
            <Save write={write} />
          </form>
        </Dialog>
      )}
    </>
  );
}
