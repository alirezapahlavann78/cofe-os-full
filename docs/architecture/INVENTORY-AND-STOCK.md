# Inventory and stock · S05

The existing Nest application imports `InventoryModule`; `OrdersModule` consumes `ConsumptionService` at the PREPARING transition. Next uses the existing cookie client and TanStack cache under `operations` with the shared Persian shell. No second API, database, upload service or mobile client. See [membership](MULTI-TENANT-SECURITY.md), [procurement](PROCUREMENT-AND-TRANSFERS.md) and `packages/contracts/src/inventory.ts` for input shapes.

## Storage and existing installations

`20261215090000_inventory` is an additive PostgreSQL transaction: Branch and BranchAccess, IngredientCategory/Ingredient/Supplier/SupplierIngredient, StockBalance/StockMovement/StockBatch, Recipe/RecipeLine, OrderConsumption/IngredientConsumption, WasteRecord, InventorySettings/InventoryAlert, InventoryOperation and Sequence, plus the [procurement](PROCUREMENT-AND-TRANSFERS.md) tables. Every inventory row carries `cafeId`; composite FKs include `cafeId` so the DB rejects cross-cafe associations. Quantities are `Decimal(18,4)` stored in the ingredient base unit; unit conversion is explicit (`G/KG`, `ML/L`, count units never convert across dimensions).

One append-only `StockMovement` ledger posts every state change through `postMovement`, which locks the balance row `FOR UPDATE`, recomputes the weighted-average cost and commits balance + movement + batch effects in one transaction. `StockBalance.quantity/avgCost/inTransit` is derived state, never edited directly (except the in-transit hold counter). PostgreSQL triggers raise `immutable inventory history` on UPDATE/DELETE of StockMovement, Order/Ingredient consumption, RecipeLine, WasteRecord and both receipt families — history is corrected only by posting a compensating `REVERSAL` movement.

Batches (`StockBatch`) are created by opening balance, purchase receipt and transfer receipt, carry unit cost and optional expiry, and are consumed FEFO (first-expiry-first-out) by sales, waste and negative reversals; `remainingQuantity` can never go below zero. `Sequence` allocates human codes (TR-, PO-, B-) per cafe. `InventoryOperation` records `(cafeId, requestId)` uniquely with an operation name and request hash: an identical replay returns the stored `resultId` unchanged, a different body or operation under the same requestId returns 409 `REQUEST_REUSED`.

## Behaviour

- **Adjustments** (`OPENING_BALANCE`, `MANUAL_INCREASE`, `MANUAL_DECREASE`, `STOCK_COUNT_ADJUSTMENT`) post positive or negative movements. Negative results are refused with 409 `NEGATIVE_STOCK` unless `InventorySettings.negativeStockPolicy` is `ALLOW`, `MANAGER_OVERRIDE` with an explicit `allowNegative` from owner/manager, or the caller is SYSTEM.
- **Waste** posts a `WASTE` movement FEFO-deducted from batches with a reason from `WasteReason` and optional evidence URL; list filters by reason, branch and date.
- **Reversal** (`POST movements/:id/reverse`, manager only) creates the opposite `REVERSAL` movement linked through `reversalOfId`; reversing a reversal, an already-reversed movement (409 `ALREADY_REVERSED`) or a blocked type — `PURCHASE_RECEIVED`, `TRANSFER_IN`, `TRANSFER_OUT`, `SALE_CONSUMPTION` — returns 400 `REVERSAL_TYPE`. Positive reversals FEFO-deduct batches.
- **Recipes and consumption:** a recipe binds a product (or variant) to ingredient lines in base units. `OrdersModule` calls `consumeForOrder` exactly once per order item at the `PREPARING` transition inside the status transaction (`OrderConsumption` unique per item); each line FEFO-deducts batches, posts `SALE_CONSUMPTION` and records ingredient-level cost. Repeat transitions are no-ops. `GET inventory/availability` returns per-recipe `{available, shortages:[{ingredient,unit,need,have}]}` for a branch.
- **Alerts and reports:** `POST alerts/refresh` recomputes LOW_STOCK, OUT_OF_STOCK, EXPIRING_SOON, EXPIRED, PO_PENDING, TRANSFER_PENDING and DISCREPANCY (severity INFO/WARNING/CRITICAL); staff acknowledge via `PATCH alerts/:id`. `GET inventory/reports` (manager) returns consumption value, waste by reason and recipe costs for a date range.

## HTTP contract

All routes relative to `/api/v1`; JWT, active membership and selected cafe required. Reads are `@Staff` (all four roles), writes follow the table; customers are denied. `PageQuery` supports `page`, `limit` (≤100), literal `search`, `branchId`, `categoryId`, `filter`/`stock`/`state`, `sort` and `dateFrom`/`dateTo`.

| Route | Contract |
|---|---|
| `GET/POST inventory/branches`, `PUT inventory/branches/:id` | Staff reads own scoped list; managers read `branches/all` and manage branches (name, unique code, currency IRT, contact fields). Registration does not create a branch; the owner creates the first one. |
| `GET/PUT inventory/access` | Manager: list memberships and set `branchIds` per membership. |
| `GET/PUT inventory/settings` | `negativeStockPolicy` (BLOCK default, ALLOW, MANAGER_OVERRIDE) and `expiryAlertDays` (0–365); staff read, managers write. |
| `GET/POST inventory/categories`, `PUT …/reorder`, `PUT …/:id` | Ingredient categories, numeric sort, archive semantics unchanged from catalog. |
| `GET inventory/ingredients[/:id]`, `POST/PUT`, `PATCH …/archive` | Base unit, code, min/preferred stock, default supplier; archived ingredients keep history. |
| `GET/POST inventory/suppliers`, `PUT/:id`, `PATCH …/archive`, `PUT …/ingredients` | Supplier CRUD plus ingredient links with last paid cost. |
| `GET inventory/stock` | Balances per branch with unit-converted quantity, avg cost, in-transit and low/out state. |
| `GET inventory/movements` | Ledger page; `type` filters one `MovementType`. |
| `POST inventory/adjustments` | `@WasteStaff`; `{requestId, branchId, ingredientId, type, quantity, unit, unitCost?, allowNegative, note}`. |
| `POST inventory/movements/:id/reverse` | `@Managers`; `{requestId, note}`. |
| `GET/POST inventory/waste` | Staff read, `@WasteStaff` write with `WasteReason`. |
| `GET inventory/batches` | FEFO batch list with remaining quantity and expiry. |
| `GET inventory/alerts`, `POST alerts/refresh`, `PATCH alerts/:id` | Staff read/acknowledge, `@WasteStaff` refresh. |
| `GET inventory/reports` | `@Managers`; date-ranged consumption, waste and recipe cost aggregates. |
| `GET/POST inventory/recipes`, `GET inventory/recipes/:id` | `@Managers`; full recipe replace is transactional (lines are rewritten). |
| `GET inventory/availability` | `@Staff`; per-branch recipe availability with shortages. |

Write bodies carry a client UUID `requestId`; replays are safe. The panel generates one per submit, shows Persian loading/error/empty states, gates mutations with `useCafeRole()` and a `confirm()` dialog before any stock write, and keeps the selected branch per identity in tab storage. Numeric values cross the wire as decimal strings.

## Deployment

Back up and review migration history before applying to a **fresh approved test target** with `npm run prisma:migrate:deploy -w cafe-api`. The immutability triggers and composite `cafeId` FKs must be preserved in future migrations. S05 SQL was applied once to disposable local PostgreSQL `cafe_s05_test` (four migrations) using the WASM test adapter; it is not in Prisma migration history. Native Prisma engine download remains blocked, so migration deploy/status and production runtime are **UNKNOWN**. See [verification](../sprints/SPRINT-05-REPORT.md).
