# Finance and payments · S06

The existing Nest application imports `FinanceModule` (`backend/src/finance`); `OrdersModule` and `OrdersPaymentsController` expose per-order payment reads and the POS record action reuses `PaymentsService`. Next uses the existing cookie client and TanStack cache under the `finance` query key with the shared Persian shell. No second API, database, upload service, payment gateway or mobile client. See [registers/expenses](CASH-REGISTERS-AND-EXPENSES.md), [refunds/reconciliation](REFUNDS-AND-RECONCILIATION.md), `packages/contracts/src/finance.ts` and `panel-cofe/src/lib/api/finance.ts` for input shapes.

## Storage and money rules

`20261216100000_finance` is an additive PostgreSQL transaction: `Payment`, `Refund`, `CashRegister`, `RegisterSession`, `RegisterTransaction`, `Expense`, `ExpenseCategory`, `Reconciliation`, `FinanceOperation`, plus `Order.paymentStatus/paidAmount/refundedAmount` (all `Decimal(12,2)`). Every finance row carries `cafeId`; composite FKs include `cafeId`, so the database rejects cross-cafe associations and every read is scoped by the caller's cafe and branch access.

**Units and precision.** All finance amounts are `Decimal(12,2)` database values exchanged as decimal strings; no JavaScript float ever computes an authoritative figure. The application currency is a single explicit unit per cafe (default `IRT`, labelled «تومان» in the panel); an order's `currency` snapshot decides which report bucket its revenue lands in (`byCurrency` + `currencyNote: MULTI_CURRENCY` when more than one appears) — **no silent conversion happens anywhere**. Payments may additionally carry a provider `currency` snapshot for reference. The panel formats with `Intl.NumberFormat('fa-IR')` and labels every amount «تومان» (IRT) or the order currency code.

**Immutable history.** PostgreSQL triggers (`finance_immutable`) raise on UPDATE/DELETE of `Payment`, `Refund` and `RegisterTransaction`; corrections are compensating records only (refunds, ADJUSTMENT transactions). `Order` payment totals are derived state maintained only by `PaymentsService.recomputeOrder` inside the same transaction as the payment/refund write. `RegisterSession` rows are frozen by `register_session_closed()` once CLOSED (only counted totals + status may have been written by the close itself), and a closed session's register can never be reopened (partial unique `RegisterSession_open_per_register` enforces at most one OPEN session per register at a time).

**Idempotency and concurrency.** Every mutating finance body carries a client UUID `requestId`; `FinanceOperation` stores `(cafeId, requestId, operation, requestHash, resultId)` uniquely. Replays inside `idempotent()` run in a `SAVEPOINT finance_op` so a unique-violation rolls back only the replayed attempt and returns the original result; a different body or operation under a used requestId returns 409 `REQUEST_REUSED`. Payments additionally recompute order totals under a `SELECT … FOR UPDATE` row lock on the order, blocking overpayment (409 `OVERPAYMENT`) even under concurrent splits.

## Behaviour

- **Manual, provider-ready payments.** `POST finance/payments` records `{requestId, orderId, method, amount, sessionId?, branchId?, reference?, note?}` against an order of the same cafe. `method` accepts the existing `PaymentMethod` union (`CASH/CARD/ONLINE/BANK_TRANSFER/OTHER` plus the pre-existing `WALLET/SNAPP_PAY/TARA`); the sprint's five methods are all present. A payment row carries status `PENDING/COMPLETED/FAILED/CANCELLED/PARTIALLY_REFUNDED/REFUNDED` (manual records start `COMPLETED`), amounts, optional register `sessionId`, cashier/actor, `reference`, note and timestamps. **No live gateway is claimed**: `reference` and status transitions are the seam a future provider adapter plugs into; nothing here contacts an acquirer.
- **Split and partial payments.** Any number of payments may be recorded against one order until `paidAmount ≥ total`; each write recomputes `Order.paymentStatus` (`UNPAID → PARTIALLY_PAID → PAID → PARTIALLY_REFUNDED → REFUNDED`), `paidAmount`, `refundedAmount` and the backend-computed outstanding (`total − paid + refunded`). Clients can never set `PAID` directly — it is derived. Overpayment beyond the outstanding amount is refused with 409 `OVERPAYMENT` (documented rule; the overpay race is covered by a test).
- **Order payment state.** `GET orders/:id/payments` (also reachable as `finance` order payment history) returns the payment list, backend outstanding and order payment status. Existing POS/orders flows are untouched apart from this additive read and the record action; POS `paymentMethod` still seeds the suggested method.
- **CASH linkage.** A `CASH` payment (and a CASH expense outflow or refund outflow) must reference an OPEN `sessionId` of an active register in the caller's branch scope; otherwise the request is refused (`CASH_SESSION_REQUIRED` family, 409) and no state moves.

## HTTP contract

All routes relative to `/api/v1`; JWT, active membership and selected cafe required. Reads are `@FinanceStaff` (`CAFE_OWNER, CAFE_MANAGER, CAFE_STAFF`); money-out and register-management writes are `@FinanceManagers` (owner/manager). Customers and baristas are denied every finance route. `FinancePageQuery` supports `page`, `limit` (≤100), `branchId`, `orderId`, `registerId`, `cashierId`, `method`, `status`, `category`, `paymentStatus`, `dateFrom/dateTo` (strict `YYYY-MM-DD`) and literal `search`. Lists return `{data, meta:{page,limit,total,totalPages}}`; every POST answers 201 with the created entity (top-level `id`).

| Route | Contract |
|---|---|
| `POST finance/payments` | Staff+; record a manual payment (see body above); recomputes the order transactionally. |
| `GET finance/payments`, `GET finance/payments/export` | Filtered payment pages; export is CSV (≤10 000 rows, UTF-8 BOM). |
| `GET finance/payments/:id` | Payment detail incl. refunds and history. |
| `GET orders/:id/payments` | Order payment summary: payments, outstanding, `paymentStatus`. |
| `GET finance/settings`, `PUT finance/settings` | Expense category names (`categories`, ≤30); staff read, managers write. |
| `GET finance/dashboard` | KPIs for the date range: gross/net sales, payments received, outstanding, refunds, expenses, estimated profit, cash balance, method distribution — labelled *estimated* where derived, never "audited". |
| `GET finance/reports/:kind` | `daily \| weekly \| monthly \| custom` series with the same honest KPI set; `GET finance/reports/branches`, `GET finance/reports/products` compare branches and product profitability (recipe costs; `costAvailable:false` + limitation note when no reliable cost exists); `GET finance/reports/export?report=…` streams CSV. |

Error bodies are `{statusCode, message, code}` with stable codes (`OVERPAYMENT`, `REQUEST_REUSED`, `CASH_SESSION_REQUIRED`, `SESSION_NOT_OPEN`, …); the panel maps 400s to «ورودی‌ها را بررسی کنید.».

## Panel

Fourteen Persian RTL routes under `/finance` (home dashboard, payments + detail, refunds + detail, cash-registers + sessions + expenses + reconciliation + reports + settings, plus detail routes) render **real backend data only** — no mock fallback. Every write goes through `useFinanceWrite` (invalidates `finance` + `operations`), sends `requestId: requestId()` from `panel-cofe/src/lib/api/finance.ts` (omitted only on endpoints whose DTOs are not `Requested` — register create/update, expense archive, settings — because `forbidNonWhitelisted` would reject it), and is gated by a confirm dialog (`ConfirmDialog`, native `<dialog>`). Payment workflow is reachable from order details/POS without altering existing POS/orders screens. Role visibility follows `useCafeRole()`: staff see record/close controls only for their own register session, managers additionally see approve/reconcile/settings actions.

## Deployment

Back up and review migration history before applying to a **fresh approved test target** with `npm run prisma:migrate:deploy -w cafe-api`. The immutability triggers, composite `cafeId` FKs and the one-OPEN-session partial unique must be preserved in future migrations. S06 SQL was applied once to disposable local PostgreSQL `cafe_s06_test` (five migrations) using the WASM adapter; it is not in Prisma migration history. Native Prisma engine download remains blocked, so migration deploy/status and production runtime are **UNKNOWN**. See [verification](../sprints/SPRINT-06-REPORT.md).
