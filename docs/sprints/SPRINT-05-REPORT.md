# Sprint 05 — Advanced Inventory & Procurement

2026-12-12 · Delivered for review. **Not production-certified.** The 11-sprint roadmap is unchanged. Sprint 06 work did not begin.

## Baseline and native Prisma

Branch `arena/c1c566d0-cofe-os-full`, based on verified main `a77df95fabe127c798e1553cb87ecb4ee601e84a` (Sprint 04 PR #4 merged). PR #5 targets main; merge status is confirmed in the delivery report, not assumed here. The Arena session fixes this branch, so the feature is delivered through a PR to main.

**BLOCKED (unchanged):** no native Prisma engine is available; download of `schema-engine` from `binaries.prisma.sh` fails with TLS socket disconnection. `prisma generate --no-engine` produced the WASM driver-adapter client used by all verification. The S05 SQL migration was applied **once** to disposable local PostgreSQL `cafe_s05_test` (recreate script gated by `ALLOW_DISPOSABLE_S05_RECREATE=yes`, four migrations total). It is not in Prisma migration history. Migration deploy/status, native generate/runtime and production deployment are **UNKNOWN**. Do not apply this SQL a second time to the same database.

## Delivered

- **Schema (`20261215090000_inventory`):** Branch/BranchAccess, ingredient categories, ingredients (base unit, min/preferred stock), suppliers with last-cost links, StockBalance/StockMovement/StockBatch, recipes, order/ingredient consumption records, waste records, purchase orders/receipts, transfers/receipts, inventory settings, alerts, idempotency ledger (`InventoryOperation`, unique `cafeId+requestId` with hash check → replay or 409 `REQUEST_REUSED`) and per-cafe `Sequence` counters. Composite `cafeId` foreign keys everywhere; PostgreSQL triggers make the movement/consumption/waste/receipt history immutable (`immutable inventory history`), so corrections are compensating `REVERSAL` movements only.
- **Stock engine:** single `postMovement` ledger writer (branch/ingredient locks, `FOR UPDATE` balance, weighted-average cost, batch commit), FEFO batch deduction, in-transit holds for transfers, negative-stock policy (`BLOCK` default, `ALLOW`, `MANAGER_OVERRIDE` + explicit override) with 409 `NEGATIVE_STOCK`, adjustments (opening/increase/decrease/count), waste with reasons/evidence, one-shot reversal with blocked types (`PURCHASE_RECEIVED`, `TRANSFER_IN`, `TRANSFER_OUT`, `SALE_CONSUMPTION` → 400 `REVERSAL_TYPE`, double reversal → 409 `ALREADY_REVERSED`).
- **Recipes and consumption:** recipe versions per product/variant, consumption exactly once per order item at the `PREPARING` transition inside the status transaction, availability endpoint with shortages, reports (consumption value, waste by reason, recipe costs), alert refresh (low/out/expiring/expired/PO/transfer/discrepancy) with acknowledge.
- **Procurement:** supplier CRUD and ingredient links; PO lifecycle `DRAFT→SUBMITTED→APPROVED→ORDERED→PARTIALLY_RECEIVED/RECEIVED` with partial receipts, over-receipt guards, FEFO batches and `PURCHASE_RECEIVED` postings; transfer lifecycle `PENDING→APPROVED→IN_TRANSIT→PARTIALLY_RECEIVED/RECEIVED→CLOSED` with dispatch FEFO deduction, destination in-transit hold, receipt-driven `TRANSFER_IN`, manager close recording unreceived remainder and a DISCREPANCY alert. All writes are `requestId`-idempotent.
- **HTTP:** `InventoryController` under `/api/v1/inventory` — reads `@Staff`, stock-writing `adjustments`/`waste`/`alerts/refresh` `@WasteStaff`, ledger `reverse`, recipes, PO/transfer management `@Managers`, receives `@Staff`. Contracts package gained `inventory.ts` shapes and status/unit/reason labels.
- **Panel:** 18 routes under `/inventory` (home, stock, ingredients + detail, movements, adjustments, waste, expiry/alerts, transfers + detail, suppliers + detail, purchase-orders + detail, recipes + detail, reports, settings) in the existing Persian RTL shell; branch picker persisted per identity, role-gated actions via `useCafeRole()`, `confirm()` before every stock write, shared `requestId` retry helper, decimal-string money/quantity formatting, `.inv-*` badge/table/dialog styles appended to `operations.css`.

## API, data and checks

New Nest `InventoryModule` mounted in the one existing API; `OrdersModule` consumes `ConsumptionService`. See the [stock contract](../architecture/INVENTORY-AND-STOCK.md) and [procurement/transfers](../architecture/PROCUREMENT-AND-TRANSFERS.md) for routes, permissions, inputs and invariants. `@cafe/contracts` shares inventory/DTO shapes; no new runtime dependency.

| Check | Executed result |
|---|---|
| Workspace lint (root, both workspaces) | PASS — import order auto-fixed and unused imports removed across S05 files |
| Typecheck | PASS — backend `tsc --noEmit` (via build) and panel `tsc --noEmit`, exit 0 |
| Backend `vitest` | PASS 47 tests (7 files) |
| Panel `vitest` | PASS 20 tests (operations/auth/catalog) |
| Production build | PASS contracts, Nest (0 TS errors), Next (18 inventory routes prerendered) |
| Base smoke (HTTP, compiled Nest + WASM adapter + `cafe_s05_test`) | PASS — opening balance → PO submit/approve/order → partial then full receive (avg cost) → recipe v1 cost → order consume at PREPARING → waste → PO_PENDING alert → report aggregates |
| Extended smoke (HTTP) | PASS — identical `requestId` replay returns the same movement id, changed body under same id 409 `REQUEST_REUSED`; decrease below stock 409 `NEGATIVE_STOCK`; manual increase posts; transfer approve→dispatch→receive: source −1 KG, destination 1 KG, `inTransit` cleared, `RECEIVED`; availability returns `available=true` with zero shortages; reversal of `PURCHASE_RECEIVED` 400 `REVERSAL_TYPE`; reversal of an increase posts `REVERSAL` with `reversalOfId`, second attempt 409 `ALREADY_REVERSED`; PO partial receive 0.4/1 → `PARTIALLY_RECEIVED` → close → `CLOSED` + DISCREPANCY alert severity WARNING |
| PostgreSQL HTTP suite (`postgres.cjs`, adapted to `cafe_s05_test`) | PASS 12 tests: auth/session/tenancy, guard chain and roles, ops concurrency, menu/POS/QR leaf scenarios |
| Chromium journey | PASS with production API + Next: fresh register → seed (2 branches, category, ingredient, supplier, opening balance, PO, transfer, waste, product, recipe) → login → all 18 `/inventory` pages visited; zero page errors, zero horizontal overflow at 1280 and 390 (36 checks), screenshots at representative sizes |
| `git diff --check` | PASS (tracked changes) |

Three defects were found and fixed during verification: nested `lines.create` must not pass `cafeId` (Prisma fills the composite FK from the parent — the previously documented pitfall); Decimal values from the WASM test client must be wrapped with `String()` before the library `Decimal`/`Q4` (otherwise `DecimalError Invalid argument` in `postMovement`); and transfer receipts must create the batch before the immutable receipt line instead of updating `batchId` afterwards (matching the PO receipt pattern). The HTTP exception filter now logs `reason` plus stack on 5xx, which is how the latter two were diagnosed.

Real browser evidence is limited to Chromium; no Safari/Firefox certification. Tests leave disposable fixture rows in `cafe_s05_test`.

## Security and permissions

Existing JWT/session, active-membership and selected-cafe guards; customer accounts denied. Owner/manager manage branches, access grants, settings, ingredients/categories/suppliers, recipes, POs and transfer lifecycle/reversal; waste-capable staff post adjustments/waste/refresh; all four staff roles read and receive. Composite tenant FKs and scoped queries reject cross-cafe references; public surface unchanged. Stock writes recheck branch, status machine and policy inside the transaction; idempotency prevents double-posting on client retries. No new session scheme, no mobile changes.

## Limitations and deferred

- Native Prisma verification/deployment BLOCKED/UNKNOWN; S05 SQL is unmanaged and applied once to a disposable database.
- No purchase payments, goods-received invoicing, supplier portal, price histories beyond last cost, or reorder suggestions. PO prices are expected costs only.
- No production/consignment stock, serial/lot tracking beyond expiry batches, cycle-count workflows, or negative-stock dashboards. Alerts are computed on refresh, not pushed.
- Transfers are branch-to-branch only (no courier tracking); discrepancy close records quantities but does not create an automatic compensating adjustment movement.
- Recipes have no prep steps, yield loss or scaling UI; availability ignores lead times and open POs.
- `cafe_s05_test` has unmanaged applied SQL; local processes/tooling are outside the repository.
- Production native setup, backup/rollout and browser matrix remain prerequisites before certification.
