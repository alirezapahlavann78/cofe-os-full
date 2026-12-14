# Procurement and inter-branch transfers · S05

Companion to [inventory and stock](INVENTORY-AND-STOCK.md). Suppliers, purchase orders and stock transfers are additional tables inside the same `InventoryModule`, same API and same panel shell. No purchasing payments, supplier portal or courier integration.

## Storage

`PurchaseOrder` + `PurchaseOrderLine` (status `DRAFT → SUBMITTED → APPROVED → ORDERED → PARTIALLY_RECEIVED | RECEIVED`, plus `CANCELLED`; `receivedBase` accumulates per line) and `PurchaseReceipt` + `PurchaseReceiptLine` (append-only; trigger-protected) record buying. `StockTransfer` + `StockTransferLine` (status `PENDING → APPROVED → IN_TRANSIT → PARTIALLY_RECEIVED → RECEIVED → CLOSED`, plus `REJECTED`/`CANCELLED`; `receivedBase` per line, `unitCost` snapshot) with `StockTransferReceipt(+Line)` record movement between Branch rows. Receipt lines are immutable history: the batch row is created first and referenced at insert — never updated afterwards. Transfers snapshot `fromBranch.currency` for display. All rows are cafe-scoped with composite FKs.

## Purchase orders

Managers create/update a PO (`branchId`, `supplierId`, `IRT` currency, expected date, lines with ingredient, quantity, unit, expected unit cost) and drive `submit`, `approve`, `order`, `cancel` through `POST purchase-orders/:id/:action` (`{requestId, reason}`). Staff read lists/details and receive: `POST purchase-orders/:id/receive` takes `{requestId, lines:[{lineId, quantity, unit, unitCost, expiresAt?, batchCode?, note?}]}`. Each receipt line must not exceed the unreceived remainder (409 `OVER_RECEIPT`); quantities convert to the ingredient base unit, batches are created FEFO-ready with supplier/PO links, `PurchaseReceiptLine` records quantity/unit cost/`baseUnitCost`, the PO line's `receivedBase` advances, `supplierIngredient.lastCost` updates, and a `PURCHASE_RECEIVED` movement posts with weighted-average cost. When every line is complete the PO becomes `RECEIVED`, otherwise `PARTIALLY_RECEIVED`. Partial receipts and repeated receipts are first-class; the whole operation is idempotent under `requestId` (`po.receive`).

## Transfers

Managers create a transfer (`fromBranchId`, `toBranchId`, lines of ingredient/quantity/unit) in `PENDING`, then `approve` or `reject`. `dispatch` (manager; staff on the source branch per access) posts `TRANSFER_OUT` FEFO-deducted from the source and parks the quantity in the destination's `inTransit` counter (`holdTransit`). Staff at the destination `POST transfers/:id/receive` with `{requestId, lines:[{lineId, quantity (base unit), note?}]}`: each receipt creates the destination batch, advances `receivedBase`, releases the in-transit hold, posts `TRANSFER_IN` and records the immutable receipt line; status becomes `RECEIVED` when complete, `PARTIALLY_RECEIVED` otherwise. Managers `close` a partially received transfer after a physical count — unreceived remainder is recorded and a DISCREPANCY alert (WARNING) is raised. Actions are idempotent under `requestId` (`transfer.<action>`); same body replays return the original id, conflicting reuse returns 409 `REQUEST_REUSED`.

Cross-cafe safety: branch scoping and composite FKs reject foreign branches; the destination branch must differ from the source; stock math runs under branch + ingredient locks inside one transaction, so concurrent dispatch/receive cannot double-spend. Negative stock policy applies at dispatch exactly as for adjustments.

## HTTP contract

Roles: reads `@Staff`; `POST inventory/transfers`, `transfers/:id/close`, `transfers/:id/:action`, `purchase-orders` create/update and `purchase-orders/:id/:action` are `@Managers`; `POST purchase-orders/:id/receive` and `POST transfers/:id/receive` are `@Staff`.

| Route | Contract |
|---|---|
| `GET inventory/purchase-orders[/:id]` | Paged POs with lines, receipts and supplier; filters by status/branch/date/search. |
| `POST inventory/purchase-orders`, `PUT inventory/purchase-orders/:id` | Full PO replace, manager only; edit allowed before receiving begins. |
| `POST inventory/purchase-orders/:id/:action` | `submit`, `approve`, `order`, `cancel` with `{requestId, reason}`; illegal transitions 409 `PO_STATUS`. |
| `POST inventory/purchase-orders/:id/receive` | Partial/full receipt as above; 409 `OVER_RECEIPT`, `LINE_COMPLETE`. |
| `GET inventory/transfers[/:id]` | Paged transfers with lines, receipts and branch names. |
| `POST inventory/transfers` | `{requestId, fromBranchId, toBranchId, notes, lines[]}` → 201. |
| `POST inventory/transfers/:id/:action` | `approve`, `reject`, `dispatch` with `{requestId, reason}`. |
| `POST inventory/transfers/:id/receive` | Staff at destination; base-unit quantities. |
| `POST inventory/transfers/:id/close` | Manager; records discrepancy remainder and alert. |

The panel provides `/inventory/purchase-orders[/:id]` and `/inventory/transfers[/:id]` with Persian status badges, confirm() before every mutation, `requestId` retry on ambiguous responses, and role-gated actions; other staff see read-only states.

## Deployment

Same migration and caveats as [inventory](INVENTORY-AND-STOCK.md): `20261215090000_inventory` applied once to disposable `cafe_s05_test`, triggers preserved, native Prisma verification **BLOCKED/UNKNOWN**. See [S05 report](../sprints/SPRINT-05-REPORT.md).
