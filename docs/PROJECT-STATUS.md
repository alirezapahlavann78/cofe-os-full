# Cafe OS — project status

**2026-12-12 · Current sprint: 06 — Finance, Payments & Cash Operations**

| Milestone | State |
|---|---|
| [Sprint 01](audit/SPRINT-01-REPOSITORY-AUDIT.md) | Static audit delivered; historical baseline |
| [Sprint 02](sprints/SPRINT-02-REPORT.md) | Merged (#2); native Prisma verification still BLOCKED |
| [Sprint 03](sprints/SPRINT-03-REPORT.md) | Merged (#3); native Prisma verification still BLOCKED |
| [Sprint 04](sprints/SPRINT-04-REPORT.md) | Merged (#4); native Prisma verification still BLOCKED |
| [Sprint 05](sprints/SPRINT-05-REPORT.md) | Merged (#5); native Prisma verification still BLOCKED |
| [Sprint 06](sprints/SPRINT-06-REPORT.md) | Implemented and tested with the isolated adapter; PR/merge status in report |
| Next approved sprint | None. Sprint 07 has not started. |

## Verified

**S06:** finance foundation in the existing Nest API and panel. Manual provider-ready payments with split/partial recording, backend-computed order payment state (no client-set `PAID`, overpayment blocked, lock-safe recompute), branch cash registers with one-OPEN-session-per-register, expected-vs-counted closes with discrepancy notes and frozen history, cashier attribution, expense pipeline (configurable categories, pending→approve/reject, edit-while-pending, archive), manager-approved refunds (≤ refundable, idempotent, compensating records, register cash outflow, original payment never deleted, no inventory restore), per-branch/day reconciliation snapshots with trigger-frozen resolved state, honest backend reports (estimated labels, multi-currency buckets, no silent conversion, recipe-cost profitability with limitation notes, CSV with UTF-8 BOM), Decimal-only money with `FinanceOperation` idempotency (SAVEPOINT replay), immutability triggers and AuditLog, RBAC via existing guards with cross-tenant/cross-branch coverage. Panel adds 14 Persian RTL `/finance` pages on real backend data with confirm-before-write and `requestId` on every `Requested` body. All gates green: lint, both typechecks, 76 backend + 34 panel tests, contracts/Nest/Next builds, `prisma validate`, fresh `cafe_s06_test` migration verify, 25/25 PostgreSQL integration scenarios, Chromium smoke (full money journey + 4-width responsive/RTL/console pass) and `git diff --check`. Native Prisma remains blocked; S06 SQL was applied once only to an isolated test database. No mobile changes, no live gateway, ERP, payroll, tax or crypto. See [payments](architecture/FINANCE-AND-PAYMENTS.md), [registers/expenses](architecture/CASH-REGISTERS-AND-EXPENSES.md), [refunds/reconciliation](architecture/REFUNDS-AND-RECONCILIATION.md) and [S06 report](sprints/SPRINT-06-REPORT.md).

### Previously verified (S05)

Additive inventory, recipe/consumption, waste, procurement and inter-branch transfer foundation in the existing Nest API and panel. Immutable append-only stock ledger with FEFO batches, weighted-average cost, in-transit holds, negative-stock policy, one-shot reversal with blocked types, purchase-order and transfer state machines with partial receipts and discrepancy close, requestId idempotency (replay / `REQUEST_REUSED`), recipe availability and inventory reports/alerts. Staff/manager/waste role gates on every route; panel adds 18 Persian RTL inventory pages with branch picker, role-gated actions and confirm() before stock writes. Workspace lint, typecheck, 47 backend + 20 panel tests, production builds, base smoke, extended smoke (idempotency, negative stock, full transfer cycle, reversal rules, partial-receive close), 12 PostgreSQL HTTP scenarios on `cafe_s05_test`, and a Chromium pass over all 18 inventory pages at two widths all passed. Native Prisma remains blocked; S05 SQL was applied once only to an isolated test database. No mobile changes, no payments, purchasing payments or CRM features. See [stock](architecture/INVENTORY-AND-STOCK.md), [procurement/transfers](architecture/PROCUREMENT-AND-TRANSFERS.md) and [S05 report](sprints/SPRINT-05-REPORT.md).

## Blockers and remaining evidence

Native Prisma engine download blocked in the sandbox. SQL was applied only to the isolated test DBs (`cafe_test`, `cafe_s05_test`, `cafe_s06_test`), not via Prisma migration history. Standard native start, managed migration run and deployment configuration remain **UNKNOWN**. Owner approval pending. See [Sprint 02 report](sprints/SPRINT-02-REPORT.md) for limitations and exact prerequisites.

[Backend setup](architecture/BACKEND-ARCHITECTURE.md) · [Sessions](architecture/AUTHENTICATION-AND-SESSION.md) · [Tenant controls](architecture/MULTI-TENANT-SECURITY.md)
