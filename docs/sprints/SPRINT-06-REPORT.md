# Sprint 06 — Finance, Payments & Cash Operations

2026-12-12 · Delivered for review. **Not production-certified.** The 11-sprint roadmap is unchanged; Sprint 07 has not started.

## Baseline

Branch `arena/c1c566d0-cofe-os-full`, based on verified main `c241093` (Sprint 05 PR #5 merged; `git diff 1a12e73 c241093` is empty, so this PR contains only S06 changes). The Arena session fixes this branch, so the feature is delivered through a PR to main.

**BLOCKED (unchanged from S05):** no native Prisma engine is available (`binaries.prisma.sh` fails with TLS disconnect). The WASM driver-adapter client (`driverAdapters` + `engineType = "wasm"`, conditional `default.js` on the `PRISMA_QUERY_ENGINE_LIBRARY` suffix) runs all verification. The S06 SQL migration was applied **once** to disposable local PostgreSQL `cafe_s06_test` (recreate script gated by `ALLOW_DISPOSABLE_S06_RECREATE=yes`, five migrations total, final triggers verified). It is not in Prisma migration history. Migration deploy/status, native generate/runtime and production deployment are **UNKNOWN**. Do not apply this SQL a second time to the same database.

## Delivered

- **Schema (`20261216100000_finance`):** `Payment`, `Refund`, `CashRegister`, `RegisterSession`, `RegisterTransaction`, `Expense`, `Reconciliation`, `FinanceOperation` plus `Order.paymentStatus/paidAmount/refundedAmount` (Decimal(12,2)). Composite `cafeId` foreign keys everywhere. PostgreSQL triggers make payments/refunds/transactions immutable (`finance_immutable`), guard order payment-state rows (`payment_guard`/`refund_guard`), freeze closed register sessions (`register_session_closed`), enforce one OPEN session per register (partial unique) and freeze resolved reconciliation snapshots while allowing only a status→RESOLVED transition with an identical snapshot (`reconciliation_guard`; DELETE always raises). Corrections are compensating records only.
- **Payments:** manual provider-ready records over the existing `PaymentMethod` union (`CASH/CARD/ONLINE/BANK_TRANSFER/OTHER` present; no live gateway is claimed — `reference`/status are the future adapter seam), statuses `PENDING/COMPLETED/FAILED/CANCELLED/PARTIALLY_REFUNDED/REFUNDED`, split/partial payments, cashier/session/reference/notes/history. Order payment state (`UNPAID/PARTIALLY_PAID/PAID/PARTIALLY_REFUNDED/REFUNDED`) is recomputed transactionally under an order row lock; clients can never set `PAID`; overpayment is refused 409 `OVERPAYMENT` (documented rule, race-tested).
- **Registers and sessions:** OPEN/CLOSED sessions with opening balance, inflows/outflows linked to orders/expenses/refunds/manual entries, expected-vs-counted close with mandatory note on discrepancy, frozen closed sessions (ADJUSTMENT entries only), one OPEN session per register (tx + partial unique), staff close limited to their own session unless manager (`SESSION_NOT_OWN`), cashier attribution via `RegisterSession.openedBy`.
- **Expenses:** configurable categories (settings array), `PENDING→APPROVED/REJECTED` with edit-while-pending, archive, receipt URL reference, approver, CASH expenses require an OPEN session (409 otherwise).
- **Refunds:** ≤ refundable, idempotent, full/partial, reason/method/reference, creator+approver+status, compensating records, cash outflow on register refunds (closed register refused), manager authorization server-side, original payment never deleted, **no inventory restore** (explicit scope decision).
- **Reconciliation:** per branch/day snapshots by method with expected vs recorded, discrepancy, notes, `BALANCED/DISCREPANCY/RESOLVED`, preserved against tampering by trigger.
- **Reports:** dashboard KPIs and daily/weekly/monthly/custom, branch comparison, method/register/expense/refund/order-revenue series and product profitability via existing recipe costs (`costAvailable:false` + limitation note when cost is unreliable) — all Decimal backend math; labels say *estimated*, never "audited profit", and multi-currency revenue is bucketed (`byCurrency`, `currencyNote: MULTI_CURRENCY`) with **no silent conversion**. CSV export (≤10 000 rows, UTF-8 BOM).
- **Money integrity:** decimal strings end to end, no JS float for authoritative values, `money()`/`div2()` string coercion for WASM Decimals, immutable history, transactions for every payment/refund/close/adjust/reconcile/status write, `FinanceOperation` idempotency (`[cafeId, requestId]` + request hash, SAVEPOINT-wrapped replay → original result, changed body → 409 `REQUEST_REUSED`), AuditLog entries (actor/cafe/branch/action/entity/before-after/requestId, no card data).
- **RBAC:** existing Roles/guards only — `@FinanceStaff` (owner/manager/staff) for reads and record/close, `@FinanceManagers` for approve/reject/refund/reconcile/register/settings writes; baristas and customers denied; server-side validation, branch scope (`assertBranch`) and cafe scoping on every route; cross-tenant/cross-branch/unauthorized cases covered by tests.
- **HTTP:** new `FinanceModule` under `/api/v1/finance` (payments, refunds, cash-registers/sessions/transactions, expenses, reconciliation, dashboard, reports, settings) + `GET /api/v1/orders/:id/payments`; `@cafe/contracts` gained `finance.ts` shapes and labels.
- **Panel:** 14 Persian RTL routes under `/finance` (dashboard, payments + detail, refunds + detail, cash-registers, sessions, expenses, reconciliation, reports, settings + detail routes) rendering **real backend data only** (no mock fallback), confirm dialogs before every financial write, `requestId` on every `Requested` DTO body, payment workflow from order details/POS (`OrderPayments`) without breaking existing POS/orders, role-gated controls (`useCafeRole`, own-session close gate).

## API, data and checks

See [payments](../architecture/FINANCE-AND-PAYMENTS.md), [registers/expenses](../architecture/CASH-REGISTERS-AND-EXPENSES.md) and [refunds/reconciliation](../architecture/REFUNDS-AND-RECONCILIATION.md) for routes, permissions, inputs and invariants.

| Check | Executed result |
|---|---|
| Workspace lint (root, both workspaces) | PASS — 0 errors, 0 warnings (import order + `require-await` fixed) |
| Typecheck | PASS — backend `tsc --noEmit` and panel `tsc --noEmit`, exit 0 |
| Backend `vitest` | PASS 76 tests (8 files, incl. 29 finance unit tests) |
| Panel `vitest` | PASS 34 tests (4 files, incl. 14 finance tests: dashboard, payment validation, partial display, refund confirm, register open/close, expense form, filters, error/loading, role visibility) |
| Production build | PASS contracts, Nest (0 TS errors), Next (38 pages prerendered) |
| `prisma validate` | PASS (env-sourced; native engine download still blocked) |
| Fresh-DB migration verify | PASS — `cafe_s06_test` recreated from scratch, all five migrations + final S06 triggers verified |
| PostgreSQL integration suite (`/tmp/s06-pg-suite.cjs`, run 9) | PASS 25/25 — 13-step flow (register→session→split payments→order state→expenses→close→refunds→reconciliation→reports/CSV BOM/audit), duplicate/concurrent (SAVEPOINT replay, overpay race `[201,409]`), over-refund, closed-register, unauthorized, cross-tenant, cross-branch, RBAC and isolation on the disposable DB |
| Chromium smoke (`s06-smoke.mjs`, production Next + API) | PASS — login → dashboard → open session → 2× split CASH payment from order details → payment detail → refund request → manager approve → expense (BANK_TRANSFER) → close at expected cash → reconciliation → reports; responsive pass over 10 routes × 1536/1280/820/390 (RTL, no horizontal overflow, h1 present) with zero console/page errors; screenshots in `/tmp/s06-shots` |
| `git diff --check` | PASS (tracked changes) |

Defects found and fixed during verification: **every panel finance write omitted `requestId`**, so all writes 400'd in production (panel tests missed it because they assert `objectContaining({method:'POST'})`) — fixed by a shared `requestId()` helper across 18 bodies (DTOs without `Requested` intentionally excluded because `forbidNonWhitelisted` rejects unknown keys); the expense create form never closed on success (`setEditing(undefined)`); idempotent replay died on a failed transaction (`25P02`) until wrapped in `SAVEPOINT finance_op`; `String(Decimal)` from the WASM engine drops trailing zeros (assert with `toFixed(2)`); and the smoke harness needed `LD_LIBRARY_PATH=/tmp/cafe-libs/lib` for Chromium plus non-`dialog` selectors for the refund/expense forms (plain panels) — no product code changes were required for the last item.

Real browser evidence is limited to Chromium; no Safari/Firefox certification. Tests leave disposable fixture rows in `cafe_s06_test`. No mobile, ERP, payroll, tax, gateway, crypto or Sprint 07–11 work was done.
