# Cafe OS — project status

**2026-12-12 · Current sprint: 05 — Advanced Inventory & Procurement**

| Milestone | State |
|---|---|
| [Sprint 01](audit/SPRINT-01-REPOSITORY-AUDIT.md) | Static audit delivered; historical baseline |
| [Sprint 02](sprints/SPRINT-02-REPORT.md) | Merged (#2); native Prisma verification still BLOCKED |
| [Sprint 03](sprints/SPRINT-03-REPORT.md) | Merged (#3); native Prisma verification still BLOCKED |
| [Sprint 04](sprints/SPRINT-04-REPORT.md) | Merged (#4); native Prisma verification still BLOCKED |
| [Sprint 05](sprints/SPRINT-05-REPORT.md) | Implemented and tested with the isolated adapter; PR/merge status in report |
| Next approved sprint | None. Sprint 06 has not started. |

## Verified

**S05:** additive inventory, recipe/consumption, waste, procurement and inter-branch transfer foundation in the existing Nest API and panel. Immutable append-only stock ledger with FEFO batches, weighted-average cost, in-transit holds, negative-stock policy, one-shot reversal with blocked types, purchase-order and transfer state machines with partial receipts and discrepancy close, requestId idempotency (replay / `REQUEST_REUSED`), recipe availability and inventory reports/alerts. Staff/manager/waste role gates on every route; panel adds 18 Persian RTL inventory pages with branch picker, role-gated actions and confirm() before stock writes. Workspace lint, typecheck, 47 backend + 20 panel tests, production builds, base smoke, extended smoke (idempotency, negative stock, full transfer cycle, reversal rules, partial-receive close), 12 PostgreSQL HTTP scenarios on `cafe_s05_test`, and a Chromium pass over all 18 inventory pages at two widths all passed. Native Prisma remains blocked; S05 SQL was applied once only to an isolated test database. No mobile changes, no payments, purchasing payments or CRM features. See [stock](architecture/INVENTORY-AND-STOCK.md), [procurement/transfers](architecture/PROCUREMENT-AND-TRANSFERS.md) and [S05 report](sprints/SPRINT-05-REPORT.md).

### Previously verified (S04)

Additive menu, modifier, POS and table QR foundation in the existing Nest API and panel. Scoped catalog CRUD/archive, explicit currency, variants, reusable modifier groups, server-authoritative Decimal pricing and immutable order item snapshots. Staff checkout channels COUNTER/DINE_IN/TAKEAWAY/ONLINE preserve the order lifecycle; table occupancy is derived from one open ticket per table, released on terminal states. Per-table opaque read-only menu tokens can be rotated/revoked. 47 backend and 20 panel tests passed, plus 12 PostgreSQL HTTP scenarios (10 leaf: tenant, permissions, input tampering, pricing, replay/duplicate, concurrency, history, QR allowlist/revocation). Browser verified the full journey and 28 responsive checks, including a failed response followed by same-request retry across reload. Native Prisma remains blocked; S04 SQL was applied once only to an isolated test database. No mobile changes, no inventory, payments or CRM features. See [menu](architecture/MENU-AND-CATALOG.md), [POS](architecture/POS-AND-ORDER-CHANNELS.md), [tables/QR](architecture/TABLES-AND-QR.md) and [S04 report](sprints/SPRINT-04-REPORT.md).

## Blockers and remaining evidence

Native Prisma engine download blocked in the sandbox. SQL was applied only to the isolated test DBs (`cafe_test`, `cafe_s05_test`), not via Prisma migration history. Standard native start, managed migration run and deployment configuration remain **UNKNOWN**. Owner approval pending. See [Sprint 02 report](sprints/SPRINT-02-REPORT.md) for limitations and exact prerequisites.

[Backend setup](architecture/BACKEND-ARCHITECTURE.md) · [Sessions](architecture/AUTHENTICATION-AND-SESSION.md) · [Tenant controls](architecture/MULTI-TENANT-SECURITY.md)
