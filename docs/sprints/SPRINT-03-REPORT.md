# Sprint 03 — Cafe Dashboard & Core Operations

2026-12-12 · Implementation delivered for owner review. **Not production-certified.**

## Baseline and dependency verification

Working branch `arena/c1c566d0-cofe-os-full` started this sprint at `931ef1c3912f9c2f267b8c1133086935ce2f8a9f`. Sprint 02 PR #2 was MERGED into main as `17bb44a04161d2a19850cae605a5a67ee232f628`. The tree was clean at preflight.

**BLOCKED:** retried `npm run prisma:generate` and `npm run prisma:migrate:deploy -w cafe-api` against a separate disposable local `cafe_s03_native` setup. Both failed downloading the Prisma 5.22 native engine checksum from binaries.prisma.sh (TLS connection failure). Native runtime and Prisma-managed migration history remain **UNKNOWN**. Do not interpret build or adapter results as verification of these steps. No reset, production migration, new schema or database change was required for Sprint 03.

## Delivered

- Nest dashboard aggregation and date boundaries, literal search, validated filtering and stable paging, projected actions and conditional status writes in the existing OrdersModule. Shared order contracts; one backend dependency (`@date-fns/tz`) for zoned dates.
- Persian RTL dashboard, hourly activity and distribution, queue alerts, recent detail links, orders page, receipt and role-based actions, destructive confirmation, kitchen queues, responsive shell, cafe switch and logout. Server-backed reads only; no fallback to fixtures. Existing HttpOnly session and live membership checks retained.
- [Operations reference](../architecture/ORDER-OPERATIONS.md) defines endpoints, counts, role matrix, currency and polling. The 10-second authenticated fallback is intentional, not push. No socket/room test applies. No mobile work or Sprint 04 development.

## Evidence

| Check | Result |
|---|---|
| Workspace `npm run typecheck`, `npm run lint`, `npm run build` | PASS; contracts, Nest and Next built; final lint clean |
| `npm test` | PASS 44 backend + 16 panel. Includes midnight/carryover, filters, scoped write conflicts, projections, loading/error/retry, counts, paging, permission-based actions, confirmation, kitchen polling/empty states and precise formatting |
| `backend/test/auth/postgres.cjs` | PASS 4/4 HTTP scenarios. Auth, session, cafe isolation, cross-role details and transitions, dates, literal search, pagination, summary, persisted rejection, concurrent confirmation (200 + 409) |
| Chromium local production builds | PASS login → dashboard → pending filter → details → confirm → kitchen → start preparation → logout. Temporary account and 28 database orders. No root horizontal overflow on four pages at widths 1536/1280/820/390 px. Not a physical-device or cross-browser certification |

Integration used compiled Nest and real isolated loopback PostgreSQL `cafe_test` with the existing two SQL migrations previously applied directly, and a temporary Prisma WASM/pg adapter outside the repository. The browser smoke harness was also temporary. Neither is a shipped runtime dependency. The committed HTTP test requires an isolated test API on port 4100 and its matching disposable loopback database, NODE_ENV=test. It creates records. Never target production.

## Limits and next gate

No reliable settlement/revenue, distinct buyer, order type, payment status, history or notifications source. Dates assume Tehran; browser date inputs use Gregorian dates. Polling is eventually consistent. Production deployment, load capacity and native startup remain unverified. Existing Sprint 02 security follow-ups still apply; no email/SMS verification added.

Before Sprint 04: obtain owner acceptance and explicit authorization, verify normal native generation, deploy existing migrations on a fresh isolated database and rerun HTTP/browser checks with the standard client. Confirm operational timezone, currency and order lifecycle assumptions with the owner. Sprint 04 has not started.
