# Refunds and reconciliation · S06

See [finance/payments](FINANCE-AND-PAYMENTS.md) for money rules and [registers/expenses](CASH-REGISTERS-AND-EXPENSES.md) for sessions. This document covers the refund lifecycle and per-branch/day reconciliation.

## Refunds

`Refund` rows are append-only compensating records: `{paymentId, orderId, cafeId, branchId, amount, currency, method, reason, reference?, sessionId?, status ∈ {PENDING, COMPLETED, REJECTED}, createdBy, approvedBy, rejectedReason?, processedAt}` — the `finance_immutable` trigger forbids UPDATE/DELETE, and **the original payment is never deleted or edited** (its status moves to `PARTIALLY_REFUNDED`/`REFUNDED` through the guarded recompute).

- **Request.** `POST finance/refunds` (`@FinanceManagers` — creating a refund is a manager action, staff only read) `{requestId, paymentId, amount, reason, method, reference?, sessionId?}`. Guards: amount must be **> 0 and ≤ refundable** (payment amount − already refunded), otherwise 409 `OVER_REFUND`; idempotent via `requestId` (replay returns the original refund). Full and partial refunds both allowed. The refund starts `PENDING`.
- **Approve/reject.** `POST finance/refunds/:id/approve` (`@FinanceManagers`, `{requestId, note?, sessionId?}`) marks it `COMPLETED`, records `approvedBy` and `processedAt`, posts the compensating order recompute (`refundedAmount`, `paymentStatus → PARTIALLY_REFUNDED/REFUNDED`) and, when the refund returns money from a register (`method=CASH` with `sessionId`, or the paying session's branch), posts a **CashRefund OUTFLOW** `RegisterTransaction` against that OPEN session — a closed session refuses with `SESSION_NOT_OPEN`. `POST finance/refunds/:id/reject` (`{requestId, reason}`) marks `REJECTED` with the reason; nothing moves. **Manager authorization is server-side** (`Roles(...MANAGERS)`), never a panel-only gate. No inventory restoration happens in S06 (explicit scope decision).

## Reconciliation

`Reconciliation` stores a **preserved snapshot** per `{cafeId, branchId, date}` (partial unique): `paymentsByMethod`/`refundsByMethod`/`expensesByMethod` JSON aggregates, `expectedCash`, `recordedCash`, `discrepancy`, `note`, `status ∈ {BALANCED, DISCREPANCY, RESOLVED}`, `createdBy`, `resolvedBy?`. Snapshots are computed by the backend from payments/refunds/expenses/closed sessions of that branch-day — never from client totals.

- **Create.** `POST finance/reconciliation` (`@FinanceManagers`, `{requestId, branchId?, date, note?}`) computes expected vs recorded cash per method, derives `discrepancy = recorded − expected` and `status = discrepancy === 0 ? BALANCED : DISCREPANCY`, and stores the snapshot. Recomputing the same day updates the snapshot in place only while it is not RESOLVED (the `reconciliation_guard` trigger otherwise rejects changes; DELETE is always rejected) — resolved snapshots are immutable history.
- **Resolve.** `POST finance/reconciliation/:id/resolve` (`@FinanceManagers`, `{requestId, note?}`) moves `DISCREPANCY → RESOLVED` **only when the snapshot fields are untouched** (trigger-enforced: a tampered amount raises before the service runs); the resolving note explains the discrepancy. `GET finance/reconciliation` pages snapshots with expected/recorded/discrepancy/status and CSV export.

## HTTP contract

| Route | Contract |
|---|---|
| `POST finance/refunds` | Managers; create PENDING refund (≤ refundable, idempotent). |
| `GET finance/refunds[/:id]`, `…/refunds/export` | Staff: refund pages/detail (filters: status, method, branch, dates). |
| `POST finance/refunds/:id/approve`, `…/reject` | Managers; approve posts compensating records (+ cash outflow when refunded from a register); reject requires reason. |
| `GET finance/reconciliation`, `…/reconciliation/export` | Staff: snapshot pages. |
| `POST finance/reconciliation` | Managers; compute + store branch/day snapshot. |
| `POST finance/reconciliation/:id/resolve` | Managers; status-only resolve, snapshot frozen by trigger. |
| `GET finance/reconciliation/:id` | Staff: single snapshot. |

## Panel

`/finance/refunds` and `/finance/refunds/[id]` show status pills, refundable maths and manager-only approve/reject buttons behind `ConfirmDialog` («تأیید و انجام استرداد» with the amount/method/reason echoed in the message). `/finance/reconciliation` owns its `creating` state, offers «محاسبه مغایرت امروز», and renders expected vs recorded vs discrepancy per method with notes. All numbers come from the backend; writes send `requestId` and invalidate `['finance']`.
