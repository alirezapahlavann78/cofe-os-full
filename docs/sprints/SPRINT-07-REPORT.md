# Sprint 07 — CRM: Customers, Segments, Loyalty & Analytics

2026-12-12 · Merged to main as PR #7 (`677eee8`). **Not production-certified.** The 11-sprint roadmap is unchanged; Sprint 08 has not started.

## Baseline

Branch `arena/4057dc8c-cofe-os-full`, based on verified main `f62d86e` (Sprint 06 PR #6 merged); merged to main as PR #7 (`677eee8`). The Arena session fixes this branch, so the feature is delivered through a PR to main.

**BLOCKED (unchanged from S05/S06):** no native Prisma engine is available (`binaries.prisma.sh` fails with TLS disconnect). All verification runs on the WASM driver-adapter client (`driverAdapters` preview feature + `PrismaPg` adapter when `PRISMA_QUERY_ENGINE_LIBRARY` ends in `.wasm`), patched after every `prisma generate` (entry switch to `.prisma/client/wasm.js` + fs-based wasm loader). S07 SQL was applied **once** to disposable local PostgreSQL `cafe_s07_test` (recreate gated by `ALLOW_DISPOSABLE_S07_RECREATE=yes`, seven migrations, triggers verified). It is not in Prisma migration history. Migration deploy/status, native generate/runtime and production deployment are **UNKNOWN**. Do not apply this SQL a second time to the same database.

## Delivered

- **Schema (`20261218100000_crm`):** `Customer`, `CustomerSegment`, `LoyaltySettings`, `LoyaltyAccount`, `LoyaltyLedger`, `MembershipTier`, `CustomerTierHistory`, `Reward`, `RewardRedemption`, `CrmOperation` plus `Order.customerId` (composite FK `(customerId, cafeId)`). Triggers: `LoyaltyLedger_immutable` and `CustomerTierHistory_immutable` (append-only history, `crm_immutable`), `LoyaltyAccount_no_negative` (balance ≥ 0 in SQL). Second migration `20261221000000_ledger_earn_partial_unique` replaces the full `(cafeId, paymentId, type)` unique with a partial unique index on `(cafeId, paymentId) WHERE type='EARN'` so proportional multi-refund reversals can accumulate while duplicate earns stay impossible.
- **Customers:** per-cafe directory with NULL-safe unique phone, tags/notes, `ACTIVE/INACTIVE` (manager-only status writes), search/filter/sort paging, live profile statistics from real order aggregates (count, spend, AOV, last order, favorite product, preferred branch), order history with items/totals/payment status/refunds, and branch-scoped visibility through `BranchAccess`. Order attribution on `POST /orders` and `POST /orders/pos` with `404 CUSTOMER_NOT_FOUND` for unknown/foreign customers.
- **Segments:** server-validated condition trees (`AND/OR` over whitelisted fields/operators), live membership and statistics (no materialized list to drift), manager-only writes, `409 SEGMENT_INVALID` on malformed trees, cross-cafe reads 404.
- **Loyalty ledger:** `EARN/REDEEM/EXPIRE/ADJUST/REVERSE` with signed points, `balanceAfter`, child links (`sourceLedgerId`), availability/expiry windows; every mutation serializes on an account `FOR UPDATE` lock; negative adjustments allocate FIFO across spendable entries; expiry posts `EXPIRE` children of un-consumed remainders and is idempotent. Manual adjust/expire are manager-only; staff may redeem rewards.
- **Finance hooks:** completed payments earn `floor(amount × earnRate)` (capped, pending/expiry aware, SAVEPOINT-guarded against duplicate awards); approved refunds reverse proportionally and cumulatively (`floor(earn × cumulativeRefunded / paymentAmount)` minus prior reversals, capped at the entry's remainder, posted as negative children). Both run inside the finance transaction — a failed award can never fail a payment.
- **Rewards & tiers:** stock-managed rewards with `409 REWARD_OUT_OF_STOCK`, redemption cancel (manager) restores points and stock; tier configuration with reorder, automatic qualification after every earn/reversal (`AUTO` history rows) and manual assign/clear (`MANUAL`), current tier = newest non-expired history row.
- **Analytics:** `GET /crm/analytics` (manager) over real aggregates — customer totals, points issued/outstanding/redeemed/expired/reversed, tier/segment distribution, top customers, acquisition trend, documented string rates, and an explicit `limitations[]` list; no estimated metrics presented as facts.
- **Idempotency & RBAC:** every write carries a client UUID `requestId` recorded in `CrmOperation` (replay → stored result, changed body → `409 REQUEST_REUSED`, SAVEPOINT-wrapped); role split follows existing guards — staff reads + create/redeem, managers for status/settings/segments/tiers/rewards-config/adjust/expire/cancel/analytics, baristas/customers denied everywhere; cafe scoping on every route (cross-tenant → 404/403, never a leak).
- **HTTP:** `CustomersController` (`/api/v1/customers`), `LoyaltyController` (`/api/v1/loyalty`), `CrmController` (`/api/v1/crm/analytics`); `@cafe/contracts` gained `crm.ts` shapes and labels.
- **Panel:** 10 Persian RTL routes — `/customers` (+ detail), `/customers/segments` (+ detail), `/loyalty`, `/loyalty/points`, `/loyalty/rewards`, `/loyalty/redemptions`, `/loyalty/tiers`, `/crm/analytics` — rendering real backend data only, `requestId()` on every write body, confirm-before-write, role-gated controls, condition-builder for segments.

## API, data and checks

See [customers/segments](../architecture/CUSTOMERS-AND-SEGMENTS.md) and [loyalty/tiers](../architecture/LOYALTY-AND-TIERS.md) for routes, permissions, inputs and invariants.

| Check | Executed result |
|---|---|
| Workspace lint (root + both workspaces) | PASS — 0 errors (backend 9 pre-existing warnings) |
| Typecheck | PASS — backend `tsc --noEmit` and panel `tsc --noEmit`, exit 0 |
| Backend `vitest` | PASS 112 tests (9 files, incl. 36 CRM unit tests) |
| Panel `vitest` | PASS 50 tests (5 files, incl. 16 CRM tests) |
| Production build | PASS contracts, Nest (0 TS errors), Next (static + dynamic routes) |
| `prisma validate` | PASS (env-sourced; native engine download still blocked) |
| Fresh-DB migration verify | PASS — `cafe_s07_test` recreated from scratch, all seven migrations + CRM triggers verified |
| PostgreSQL integration suite (`/tmp/s07-pg-suite.cjs`) | PASS **109/109** — 15 phases: migration/trigger state, auth+seeds, customer directory (create/idempotent replay/`REQUEST_REUSED`/phone dup/NULL phones/search/status/RBAC/cross-cafe 404), order attribution (DB-stored, unknown/foreign customer, checkout), loyalty settings + concurrent same-`requestId` adjust (1 row) + partial payments with earning (exactly 2 EARNs across 3 requests), proportional refund reversal (10 then cumulative 25), ledger/balance SQL triggers, concurrent full-balance draw (`[201,409]`, balance → 0), rewards redemption/replay/stock/cancel/overdraw, tiers (create/reorder/AUTO qualification/manual clear/immutable history), segments (stats/members/RBAC/invalid tree/cross-cafe), branch-scoped history, points expiry (10 then no-op), order-history content, analytics (all fields + RBAC), cross-cafe write isolation |
| `git diff --check` | PASS |

**Browser smoke:** NOT re-run for S07 — the S06 Chromium harness lived in `/tmp` and was lost with it; this sandbox has no Chromium binary and browser downloads are blocked. UI evidence is the 50 panel tests (16 CRM) plus the production Next build; real-browser certification remains limited to the S06 report.

Defects found and fixed during verification (beyond the earlier `import type` DTO imports and `@IsUUID`-on-cuid validation fixes):

1. **Loyalty hooks never fired in production:** `payments.service.ts`/`refunds.service.ts` type-imported `LoyaltyService`, so Nest emitted `design:paramtypes: [_, Function]` and `@Optional()` resolved it to `undefined` — every EARN/REVERSE was a silent no-op (unit tests constructed the service by hand and missed it). Fixed with value imports; the suite now proves earning and reversal over real HTTP.
2. **Refunds *increased* the balance:** `onRefundCompleted` posted `REVERSE` with positive `points`. Fixed to `-delta`, prior reversals read as `Math.abs(sum)`, `reversedTotal` accumulates magnitudes.
3. **Cumulative reversals were swallowed:** the full `(cafeId, paymentId, type)` unique raised P2002 on the second `REVERSE` per payment, which the SAVEPOINT converted into a silent no-op. Fixed by migration `20261221000000_ledger_earn_partial_unique` (partial unique EARN index; per-refund guard kept).
4. **Tier reorder always 400:** `TierReorderDto.ids` validated the array with `@IsString()` instead of `@IsString({each:true})`. Fixed; suite asserts saved ordering.
5. Suite-side harness facts: category rows have no `updatedAt`, legacy `POST /orders` requires a `categoryId:null/currency:null` product and `USD`, `CASH` payments need an open register session (`SESSION_REQUIRED`), approve/cancel/expire answer 201 — encoded in the suite, no product changes needed for those.

Real browser evidence is unavailable this sprint (see above). Tests leave disposable fixture rows in `cafe_s07_test`. No mobile, ERP, payroll, tax, gateway, crypto or Sprint 08–11 work was done.
