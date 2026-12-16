# Cash registers, sessions and expenses · S06

See [finance/payments](FINANCE-AND-PAYMENTS.md) for money rules (units, idempotency, immutability) and [refunds/reconciliation](REFUNDS-AND-RECONCILIATION.md) for refund outflows and day reconciliation. This document covers branch cash registers, register sessions/transactions and the expense pipeline.

## Storage

`CashRegister` (per branch: name, unique `code`, `isActive`; **no createdBy** — the register itself is branch infrastructure) and `RegisterSession` (`OPEN/CLOSED`, `openingBalance`, `expectedClosing`, `countedClosing`, `discrepancy`, `note`, `openedBy` = session owner, `closedBy`, timestamps). `RegisterTransaction` is the append-only cash ledger: `kind ∈ {PAYMENT, EXPENSE, REFUND, MANUAL_IN, MANUAL_OUT, ADJUSTMENT}`, `direction ∈ {INFLOW, OUTFLOW}`, amount, optional links to `sessionId/orderId/paymentId/refundId/expenseId`, actor and note; the `finance_immutable` trigger forbids UPDATE/DELETE, so a closed session is corrected only by an `ADJUSTMENT` transaction (direction + note required).

`Expense` carries `category` (enum `RENT/SALARIES/SUPPLIES/UTILITIES/MAINTENANCE/MARKETING/DELIVERY/OTHER`), `amount`, `method`, optional `sessionId`, `expenseDate`, `notes`, `receiptUrl` (HTTPS reference only — no file upload), `status ∈ {PENDING, APPROVED, REJECTED}`, `approvedBy`, `archivedAt` and an expense history kept through the audit log. `ExpenseCategory` holds the per-cafe configurable name list (`FinanceSettings`-style `categories` array, ≤30) used by the panel selector.

## Behaviour

- **Sessions.** `POST finance/cash-registers/:id/open` ({requestId, openingBalance}) starts an OPEN session; a partial unique index guarantees **one OPEN session per register**, and opening an already-open register returns 409 `SESSION_ALREADY_OPEN`. `POST finance/cash-registers/sessions/:id/close` ({requestId, countedCash, note?}) computes `expectedClosing = opening + inflows − outflows` from the transaction ledger inside the closing transaction, stores counted/expected/discrepancy, flips status to CLOSED and freezes the row. When `discrepancy ≠ 0` a non-empty `note` is mandatory (409 `CLOSING_NOTE_REQUIRED`); the close is refused for a session that is not OPEN (`SESSION_NOT_OPEN`) or one the caller does not own unless the caller is owner/manager (`SESSION_NOT_OWN` — staff may close only their own session). One active session per register also means register updates (`PUT finance/cash-registers/:id`) are manager-only and never touch history.
- **Attribution.** Payments/expenses/refunds that move cash name the `sessionId`; the session's `openedBy` is the cashier of record. Cashiers are **not** assumed to own every register: without explicit `BranchAccess` grants a staff member may act on any active branch, but once grants exist the branch scope (`assertBranch`) limits them, and session ownership is checked separately from branch scope (cross-branch attempts fail 403 before ownership, tested).
- **Transactions.** `POST finance/cash-registers/sessions/:id/transactions` ({requestId, kind: MANUAL_IN|MANUAL_OUT|ADJUSTMENT, direction, amount, note}) posts manual inflows/outflows; `ADJUSTMENT` requires direction and note and is the only sanctioned way to correct a closed session's effective cash (the session row itself stays frozen).
- **Expenses.** Staff create PENDING expenses (CASH requires an OPEN session of the branch scope); the creator may `PUT finance/expenses/:id` **while PENDING** (edit-while-pending), then owners/managers `POST …/approve` (optionally naming the paying `sessionId`, which posts an OUTFLOW transaction) or `POST …/reject` with a reason. `PATCH finance/expenses/:id/archive` toggles archive without deleting history. Approval records `approvedBy`; every transition lands in `AuditLog` (actor/cafe/branch/action/entity/before-after/requestId; no card data).

## HTTP contract

| Route | Contract |
|---|---|
| `GET finance/cash-registers`, `GET finance/cash-registers/:id` | Staff: register list/detail for the caller's branch scope. |
| `POST finance/cash-registers`, `PUT finance/cash-registers/:id` | `@FinanceManagers`; `{name, code, branchId, isActive}` (no requestId — DTO is not `Requested`). |
| `POST finance/cash-registers/:id/open` | Staff+; `{requestId, openingBalance}`; 409 if a session is already open. |
| `GET finance/cash-registers/sessions[/:id]`, `…/sessions/export` | Session pages with expected/counted/discrepancy and owner. |
| `POST finance/cash-registers/sessions/:id/close` | Staff+ with own-session/manager gate; `{requestId, countedCash, note?}`. |
| `POST finance/cash-registers/sessions/:id/transactions` | Staff+; manual in/out/adjustment on an OPEN session. |
| `GET finance/cash-registers/transactions` | Ledger page (kind/direction/register/date filters). |
| `GET finance/expenses[/:id]`, `…/expenses/export` | Staff: filtered expense pages. |
| `POST finance/expenses`, `PUT finance/expenses/:id` | Staff+; `{requestId, category, amount, method, expenseDate, sessionId?, notes?, receiptUrl?}`; PUT only while PENDING. |
| `POST finance/expenses/:id/approve`, `…/reject` | `@FinanceManagers`; approve may name `sessionId` (posts outflow); reject requires reason. |
| `PATCH finance/expenses/:id/archive` | `@FinanceManagers`; `{archived}` (no requestId). |
| `GET/PUT finance/settings` | Expense category names; staff read, managers write (no requestId). |

## Panel

`/finance/cash-registers`, `/finance/sessions`, `/finance/expenses` render backend lists with Persian empty/loading/error states (`role="alert"` + «تلاش دوباره»). The sessions list gates the close button on `(manage || s.openedBy === identity) && s.status === 'OPEN'`. The expense create/edit form closes via `setEditing(undefined)` on success (`editing !== undefined` renders the form; `null` = create mode). Every write is confirmed and carries `requestId` (except the three DTOs that forbid it, see payments doc).
