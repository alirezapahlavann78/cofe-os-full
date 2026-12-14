# Sprint 04 — Menu, POS & Order Channels

2026-12-12 · Delivered for review. **Not production-certified.** The 11-sprint roadmap is unchanged. No Sprint 05 work began.

## Baseline and native Prisma

Branch `arena/c1c566d0-cofe-os-full`, fast-forwarded from verified main `90eb60284b786565e70c80a694ed4355d4e6fdb1` (Sprint 03 PR #3 merged). PR #4 targets main; merge status is confirmed in the delivery report, not assumed here. The requested separate feature branch could not be created because the Arena session fixes this branch; work is isolated on it and merged through a PR to main.

**BLOCKED:** retried native `prisma --version`; download of `schema-engine.gz.sha256` from `binaries.prisma.sh` failed with TLS socket disconnection. No installed native engine is available. `prisma validate` and schema format passed using the installed tool without an engine download. `prisma generate --no-engine` passed for the adapter client. The new SQL migration was applied once directly to disposable local PostgreSQL `cafe_test` (verified order count 67 / amount 13,440,078.20 unchanged before and after). It is not in Prisma migration history. Migration deploy/status, native generate/runtime and production deployment are **UNKNOWN**. Do not apply this migrated SQL schema a second time to the same database.

## Delivered

- **Menu and catalog:** owner/manager CRUD for categories (visibility, archive, compact display, image, localized English name, sort), products (category, currency, SKU, flags, tags, gallery, prep time, paging/filter/search, bulk availability, archive/restore), explicit-price variants and reusable min/max modifier groups/options with assignments. Product forms replace child configuration atomically; edits do not rewrite receipts. Existing legacy products stay editable but cannot be sold through the new checkout until assigned a real category and currency. No uploads; HTTPS image references only.
- **Panel:** `/menu` read-only preview, `/menu/categories`, `/menu/products`, `/menu/products/new` and `[id]`, `/menu/settings` for groups, `/pos` counter/dine-in/takeaway/online sales, `/tables` with occupancy/current ticket/QR preview/download/rotation/revocation, and `/m/[token]` anonymous read-only menu. Persian RTL shared S03 shell/design tokens; confirmation dialogs, loading/error/empty states, keyboard-operable native controls.
- **POS:** search/category product grid, variant and modifier selection, notes, quantity and cart editing, local BigInt preview, server Decimal totals, order confirmation. Pending requests are pinned per identity in tab storage; ambiguous network results allow explicit retry of the same UUID and payload. Stale prices or a claimed table are rejected, not overwritten. Availability, session and permissions are rechecked by the server. No discount mechanism yet, so none is offered. Payment method is recorded as intended method only; no paid status or payment processing.
- **Tables/QR:** capacity/floor label/sort/active flag, derived occupancy, checkout-only assignment, SQL partial unique open-ticket invariant. Completion, cancellation and rejection release the table automatically; disabling an occupied table is refused. No reservation state or customer ordering endpoint. Public menu projection is an explicit allowlist and requires active cafe, active table and current 32-byte token.
- **Seed:** removed the destructive legacy cleanup and fixed default credentials. The transaction now upserts only deterministic fixtures and requires an explicit isolated test database/flag and caller-provided password; existing rows are not overwritten. Executed twice; fixture order count stayed 10.

## API, data and checks

New Nest `CatalogModule` mounted in the one existing API; POS joins the existing `OrdersModule`/OrderService. `20261212210000_catalog` adds Category, Variant, ModifierGroup, ModifierOption, ProductGroup, CafeTable, nullable Product extensions, Order channel/table/request fields, OrderItem note/variant snapshot and indexes/constraints. See the [menu contract](../architecture/MENU-AND-CATALOG.md), [POS rules](../architecture/POS-AND-ORDER-CHANNELS.md) and [tables/QR](../architecture/TABLES-AND-QR.md) for routes, permissions, inputs and invariants. `@cafe/contracts` shares catalog/checkout/public-menu shapes and `qrcode.react` is the only new runtime dependency.

| Check | Executed result |
|---|---|
| Workspace typecheck, lint | PASS |
| Backend `vitest`, panel `vitest` | PASS 47 + 20 tests (adds decimal checkout unit checks and cart/public-preview component checks) |
| Production build | PASS contracts, Nest, Next (16 static pages plus dynamic routes) |
| Prisma format/validate, generated no-engine adapter client | PASS; native commands BLOCKED as above |
| PostgreSQL HTTP suite (`postgres.cjs`) | PASS 12 tests total: 4 prior scenarios + S04 parent with 7 leaf checks; the S04 checks cover tenant identifiers/roles, foreign choices, invalid selection, price/currency tamper, bulk atomicity, duplicate replay, concurrent dine-in and release, allowlist/rotation/revocation, reorder/channels/inactive table, unavailable/archive/restore and historical prices |
| Seed | PASS on disposable `cafe_test` twice, no duplicate fixture orders; not exercised on another database |
| `git diff --check` | PASS (tracked changes) |
| Chromium journey | PASS with existing API/Next production build: login, menu preview, category, modifier group/option, product with variant and linked group, POS variant/modifier/counter, simulated lost POS response across reload with one order ID, table, dine-in, QR generation/preview/download, public menu. 28 no-root-horizontal-overflow checks (7 pages × 4 widths) passed; screenshots inspected at representative sizes. Public flow was real unauthenticated API fetch. |

Real browser evidence is limited to Chromium; no Safari/Firefox certification. Router interception simulated network failure, not a real server drop. Tests leave disposable fixture rows in the local test DB.

## Security and permissions

Owner/manager edit catalog, groups, tables and tokens. All four staff roles can read products/lists/preview/tables without tokens and use POS; group management and mutating routes remain owner/manager. Selected-role checks use the existing membership guard; customer accounts denied. Composite tenant FKs and scoped queries reject cross-cafe references; public responses exclude IDs, SKU, staff, private notes, orders and internal metadata. Price is recomputed from current records; expected price mismatch and duplicate key reuse with changed content return 409. No new session/auth scheme, no mobile changes.

## Limitations and deferred

- Native Prisma verification/deployment BLOCKED/UNKNOWN; migration history was not managed by Prisma.
- No image upload service, drag-reorder UI or realtime POS/menu push; numeric order fields and authenticated reads are used. Cart/table data can be stale until refresh/poll; checkout revalidates.
- No discounts, payment confirmation, refunds, cash drawer, shifts, reconciliation, inventory/recipes or customer ordering. ONLINE is staff entry, not customer self-service.
- No reservation workflow, table merging, split bills or multi-table tickets. No public endpoint rate limiting/log redaction deployment yet; token links grant read-only menu access to anyone holding them until revoked.
- Aborting/replacing child variants/options changes their IDs; stale carts require reselection. No independent order notes history or item undo beyond editable cart.
- `cafe_test` has unmanaged applied SQL; local processes/tooling are outside the repository. Test fixtures remain in that disposable database.
- Production native setup, backup/rollout and browser matrix remain prerequisites before certification. Sprint 05 is not authorized by this report.
