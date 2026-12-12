import { Coffee } from 'lucide-react';
import type { ReactNode } from 'react';

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <main className="auth-frame">
      <section className="auth-pane">
        <div className="auth-content">
          <div className="auth-brand" dir="ltr">
            <span>
              <Coffee size={26} strokeWidth={2.1} />
            </span>
            <b>
              Cafe<span>OS</span>
            </b>
          </div>
          {children}
        </div>
      </section>
      <aside className="auth-photo" aria-label="کافه او اس">
        <div>
          <span className="photo-kicker" dir="ltr">
            CAFE OS <i /> MANAGEMENT SUITE
          </span>
          <h2>مدیریت کافه، به سادگی یک فنجان قهوه</h2>
          <p>سفارش‌ها و کارهای روزانهٔ کافه را یک‌جا مدیریت کنید.</p>
        </div>
      </aside>
    </main>
  );
}
