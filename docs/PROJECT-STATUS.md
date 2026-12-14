# Cafe OS — project status

**2026-12-12 · Current sprint: 04 — Menu, POS & Order Channels**

| Milestone | State |
|---|---|
| [Sprint 01](audit/SPRINT-01-REPOSITORY-AUDIT.md) | Static audit delivered; historical baseline |
| [Sprint 02](sprints/SPRINT-02-REPORT.md) | Merged (#2); native Prisma verification still BLOCKED |
| [Sprint 03](sprints/SPRINT-03-REPORT.md) | Merged (#3); native Prisma verification still BLOCKED |
| [Sprint 04](sprints/SPRINT-04-REPORT.md) | Implemented and tested with the isolated adapter; PR/merge status in report |
| Next approved sprint | None. Sprint 05 has not started. |

## Verified

**S04:** additive menu, modifier, POS and table QR foundation in the existing Nest API and panel. Scoped catalog CRUD/archive, explicit currency, variants, reusable modifier groups, server-authoritative Decimal pricing and immutable order item snapshots. Staff checkout channels COUNTER/DINE_IN/TAKEAWAY/ONLINE preserve the order lifecycle; table occupancy is derived from one open ticket per table, released on terminal states. Per-table opaque read-only menu tokens can be rotated/revoked. 47 backend and 20 panel tests passed, plus 12 PostgreSQL HTTP scenarios (10 leaf: tenant, permissions, input tampering, pricing, replay/duplicate, concurrency, history, QR allowlist/revocation). Browser verified the full journey and 28 responsive checks, including a failed response followed by same-request retry across reload. Native Prisma remains blocked; S04 SQL was applied once only to an isolated test database. No mobile changes, no inventory, payments or CRM features. See [menu](architecture/MENU-AND-CATALOG.md), [POS](architecture/POS-AND-ORDER-CHANNELS.md), [tables/QR](architecture/TABLES-AND-QR.md) and [S04 report](sprints/SPRINT-04-REPORT.md).

### Previously verified (S03)

One Nest API, PostgreSQL/Prisma and Next panel preserved. Auth/session and membership contracts, isolated cafe operations, transactional owner onboarding, rotation, logout, Persian access screens, real-data-only order client and health check implemented. [Dashboard and order operations](architecture/ORDER-OPERATIONS.md) add scoped server aggregates, filtered lists, details, guarded status changes and kitchen queues with authenticated polling. Workspace typecheck, lint, builds, 44 backend and 16 frontend tests passed. Four HTTP scenarios passed with compiled Nest, a Prisma WASM test adapter and real temporary PostgreSQL. Chromium login through status changes and logout passed at four viewport widths. No mobile changes.

## Blockers and remaining evidence

Native Prisma engine download blocked in the sandbox. SQL was applied only to the isolated test DB, not via Prisma migration history. Standard native start, managed migration run and deployment configuration remain **UNKNOWN**. Owner approval pending. See [Sprint 02 report](sprints/SPRINT-02-REPORT.md) for limitations and exact prerequisites.

[Backend setup](architecture/BACKEND-ARCHITECTURE.md) · [Sessions](architecture/AUTHENTICATION-AND-SESSION.md) · [Tenant controls](architecture/MULTI-TENANT-SECURITY.md)
