# Menu and catalog · S04

The existing Nest application imports `CatalogModule`; `OrdersModule` consumes the same catalog query shape and lock helper. Next uses the existing cookie client and TanStack cache under `operations`. No second API, database, upload service or mobile client. See [membership](MULTI-TENANT-SECURITY.md) and `packages/contracts/src/catalog.ts` for input shapes.

## Storage and existing installations

`20261212210000_catalog` is an additive PostgreSQL transaction. Category, ModifierGroup and CafeTable point to Cafe. Product retains its legacy text `category` and gains a nullable scoped category relation, currency, SKU, gallery and tag arrays, activation and featured flags. `categoryId` is authoritative, not the legacy text copy. Variant and ModifierOption belong to product and group respectively. ProductGroup is a many-to-many join. Composite FKs include cafeId so the DB also rejects cross-cafe associations. Category, group and table names and non-null product/variant SKUs are unique within each cafe (separate SKU namespaces). Choice names are unique per parent. Sorting is numeric ascending, then name and ID, with featured products first. Group links tie-break by ID.

No migration invents a currency or category for old products. They remain accessible in product management. Assign a real category and explicitly confirm the correct currency and price before listing them. Editing a legacy price does **not** convert the amount. Old receipts are independent. See [POS](POS-AND-ORDER-CHANNELS.md) for legacy request restrictions.

## HTTP contract

All routes relative to `/api/v1`. JWT, active membership and selected cafe are required. Owner/manager writes only. All four panel roles can read lists, product details, preview and tables; standalone group administration requires manager/owner. Public access is limited to the [QR projection](TABLES-AND-QR.md).

| Route | Contract |
|---|---|
| `GET menu/categories` | Array including non-archived product count. `search` on name/English, `filter=visible`, `hidden`, `archived` or `all`; defaults to non-archived. |
| `POST menu/categories`, `PUT menu/categories/:id` | Full `CategoryInput`: name, English name, description, imageUrl, visible, compact, archived, sortOrder. Change sortOrder to reorder. Archive hides descendants without changing products. Restore by clearing archived. |
| `GET menu/products`, `GET menu/products/:id` | List returns `{data,meta:{page,limit,total,totalPages}}`; details include variants and links with groups and options. `search` on literal name/SKU or exact tag, `categoryId`, `page` from 1, `limit` 1–60 (18 default), `filter=active`, `inactive`, `available`, `unavailable`, `archived` or `sale`. Default excludes archived. |
| `POST menu/products`, `PUT menu/products/:id` | Full `ProductInput`. Positive or zero decimal strings, 8 integer digits and at most 2 decimals. Up to 50 explicit-price variants, 20 distinct groupIds, 10 gallery URLs and 20 tags. |
| `PATCH menu/products/:id/archive` | `{archived:boolean}` sets or clears deletedAt; no physical product deletion. |
| `PATCH menu/availability` | `{ids:string[],isAvailable:boolean}`; 1–100 distinct non-archived products. All must match the cafe or the transaction rolls back. |
| `GET/POST menu/groups`, `PUT menu/groups/:id` | Array / full `GroupInput`. Min zero means optional; max one is single-select. Min ≤ max ≤ number of options. Enabled groups need enough available choices. Only matching currency groups may be assigned. |
| `GET menu/preview` | Same public projection as QR, via authenticated cafe context. |

Writes return the saved parent (bulk: count); re-read to obtain generated child IDs. PUT replaces the parent configuration, including variant or option sets, transactionally. Child IDs can change; stale carts must reselect. Concurrent manager edits are serialized, last submitted full version wins; no collaborative editing. No hard delete for categories or products. Active, available products in visible non-archived categories can be sold; when variants exist at least one available choice is required. Disabled groups are not offered. Images are public HTTPS references, not uploads. Use trusted hosting without credentials or private query parameters. Visitors load images directly with no referrer. The panel does not verify external image availability.

## Deployment

Back up and review migration history before applying to a **fresh approved test target** with `npm run prisma:migrate:deploy -w cafe-api`. Preserve the SQL-only partial unique index and checks when generating future migrations. Review index locks on large installations. No production migration authorized here. The seed no longer clears rows: it requires NODE_ENV=test, loopback `127.0.0.1` database `cafe_test` without URL query parameters and an operator-supplied `CAFE_TEST_SEED_PASSWORD` (12+ characters, max 72 bytes). Only use on disposable test databases. Existing fixtures are not overwritten. See [verification](../sprints/SPRINT-04-REPORT.md).
