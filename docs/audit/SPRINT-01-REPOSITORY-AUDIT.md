# Cafe OS — Sprint 01 repository audit

**2026-12-12 · Documentation only · Owner review pending**
Repository `alirezapahlavann78/cofe-os-full` · `main` at `2bad1938c78d223533408c03a17a1e5f5ab62c8d` (matched local HEAD and remote branch at inspection). [Project status](../PROJECT-STATUS.md)

## 1. Executive summary

**Keep the existing web app, Nest API and PostgreSQL design. Do not sign off on production readiness.** This is a real, partially implemented order-management system, not an empty scaffold or a mock-only backend. The most important distinction is between what the panel can display and what the API actually persists. A rendered order list is not proof of a working integration.

**Evidence boundary:** tracked source, configuration examples, manifests, lockfile, SQL and test definitions. No dependencies installed, processes started, database contacted, seed executed or mobile repository accessed. Runtime behavior, deployment settings, migration history in any live database, build, lint, typecheck, test pass rate, accessibility conformance and performance: **UNKNOWN**. Findings about behavior are static observations, not reproduced failures. Security coverage is a defensive control inventory and assurance priorities, not vulnerability discovery or penetration testing.

## 2. Repository inventory

Baseline: 84 tracked entries including one gitlink. No tracked README, architecture docs, Dockerfile, Compose, deployment manifest, CI workflow or `.gitmodules` at this revision. External infrastructure and documentation: **UNKNOWN**.

| Path | Verified responsibility |
|---|---|
| `package.json`, `package-lock.json`, `.gitignore` | Private `cafe-platform` 0.1.0, three npm workspaces; one root v3 lockfile, 938 package records including links and root. No alternative lockfile. |
| `panel-cofe/` | `cafe-web`; Next starts at `src/app/layout.tsx` and `page.tsx`. `src/components`, `hooks`, `lib`, `types`; Next, TypeScript, PostCSS, Tailwind and ESLint configs, `.env.example`. Tracked `tsconfig.tsbuildinfo` is generated metadata, not proof of a successful build. |
| `backend/` | `cafe-api`; `src/main.ts` bootstraps `src/app.module.ts`. `src/{auth,common,config,events,orders,prisma}`, `prisma/`, `test/`, Nest CLI, TS, ESLint, Vitest configs and `.env.example`. |
| `packages/contracts/` | `@cafe/contracts` 0.1.0 linked locally; `src/{index,auth,orders}.ts` exposes types and constants. Exports resolve to compiled `dist` root and subpaths. |
| `mobile-finaly` | Mode 160000 gitlink `1de120fc41d52ac0e66624cd86fba54449f77457`, not a workspace. Mobile code, build, dependencies and integration **UNKNOWN**; out of scope. No Barista or Admin app here. |

**Scripts** (manifest inventory, not executed):

- Root: `build`, `typecheck` (contracts → API → web), `lint` (API then web), `test` (API only), `prisma:validate`, `prisma:generate`. No root dev orchestration.
- Web: `dev`, `build`, `start`, `lint`, `typecheck`. Contracts: `build`, `typecheck`.
- API: `build`, `start`, `start:dev`, `start:debug`, `start:prod`, `lint` (**writes** via `--fix`), `typecheck`, `test`, `test:watch`, `test:coverage`, `prisma:validate`, `prisma:generate`, `prisma:migrate`, `prisma:migrate:deploy`, `prisma:studio`, `seed`. Seed includes cleanup logic; never use as an audit check.

**Configuration:** `backend/src/config/config.module.ts` loads `.env.local` then `.env`; example groups `DATABASE_URL`, JWT signing/lifetime settings, environment, port, prefix/version, Swagger and development identity. Panel example defines `NEXT_PUBLIC_API_BASE`, `NEXT_PUBLIC_MOCK_FALLBACK`, cafe branding variables. Only API base and fallback drive the reviewed client; shell branding is literal. Browser base defaults to same origin; no Next API handlers or rewrites in `next.config.js`. API and Next dev defaults both target port 3000. Actual proxy, port mapping and environment: **UNKNOWN**.

## 3. Actual technology stack

Node requirement `>=22`; observed audit shell **Node 22.22.3 / npm 10.9.8**. No exact project package-manager pin. Production runtime **UNKNOWN**. Versions below are lock resolutions, not installed versions. Direct workspace dependency declarations match lock workspace records; package fetchability **UNKNOWN**.

**Classification:** I = Present but incomplete (including integrated source with execution unverified); M = Missing in this repository; D = Requires a migration decision. No runtime feature is labeled “Present and working” without execution. No target technology is ruled “Not appropriate for the current project” merely because it is absent.

| Technology | State | Evidence / limit |
|---|---|---|
| Next.js 15.5.25, React / React DOM 19.3.0 | I | Next scripts and React components; no running build verified |
| App Router | I | Root layout, redirect and three content pages; no route-level error/loading files |
| TypeScript 5.9.3 (web / backend / contracts) | I | Strict web and contracts; API `strict: false`, module compatibility unresolved |
| Tailwind CSS 3.4.19 | I | PostCSS plugin, directives and utilities; two config files |
| Responsive RTL | I | Persian document direction, breakpoint grids; mobile shell concerns below |
| TanStack Query 5.103.1 | I | Declared, no provider or source usage found |
| React Hook Form 7.88.0 / resolvers 3.10.0 | I | Declared, no form integration found |
| Zod 3.25.76 | I | Web `lib/validators.ts` schemas, no consumer found; API uses class-validator |
| Accessible component system | M | Local components and some labels, no systematic accessible primitives or checks |
| NestJS 10.4.22 / Express adapter | I | Single bootstrap, controllers and providers; startup **UNKNOWN** |
| Modular monolith | I | One application, shared modules; some data access crosses repository boundaries |
| REST / API versioning | I | Eight handlers, configurable global URL prefix; clients assume `/api/v1` |
| WebSocket readiness | I | Domain event hooks only; WebSocket transport, subscriptions and delivery guarantees M |
| PostgreSQL (server version **UNKNOWN**) / Prisma CLI and client 5.22.0 | I | PostgreSQL provider, service and repository; no live verification |
| Migrations / relational constraints / indexes | I | Initial SQL includes FKs, uniqueness and indexes; application and query plans **UNKNOWN** |
| Transaction safety | I | Nested order write, not an atomic end-to-end workflow |
| Monetary representation | D | Existing decimals vs integer display; decide units before changing existing records |
| Redis / BullMQ | M | Neither cache nor queue integration found |
| Object storage | M | URL fields only, no upload/storage service |
| Structured logging / error monitoring | M | Nest Logger and console output, no structured pipeline or monitoring integration found |
| Automated testing | I | Vitest 2.1.9 with V8 coverage configuration; API unit tests only |
| Docker / CI/CD | M | No in-repo automation; externally managed equivalents **UNKNOWN** |

## 4. Frontend assessment

Evidence: `panel-cofe/src/app`, `components/{shell/AppShell,orders/OrderViews}.tsx`, `hooks/orders/useOrders.ts`, `lib/{navigation,status,money,i18n,validators}.ts`, `lib/{orders,api}/`, `types/frontend.ts`.

| Route | Implemented source | Missing or partial states |
|---|---|---|
| `/` | Server redirect to `/dashboard` | No sign-in or session resolution in this route |
| `/dashboard` | Requests first eight orders, cards, compact table, distribution and links; loading text and shared empty table | No request error UI. Revenue sums the returned sample, not settled daily sales. Unique customers and active counts use the sample without day boundaries; 18 minutes, growth and trend copy are literals. Six of nine statuses charted with raw codes. |
| `/orders` | Search, status, payment, fulfillment, date and amount controls, table, links and pagination; loading, error and empty UI | New-order button has no handler. Error and empty views may coincide; no explicit retry. Only status and pagination are applied by the list API. |
| `/orders/[id]` | Loading, combined error/not-found state, items, totals, customer, timeline, transition confirmation and rejection input | No distinct recovery for access/network errors. Timeline compares different step arrays; preceding step can be omitted. Actions derived from status, not effective role. Delivery and customer fields not reliably supplied. |

**Navigation and placeholders:** only dashboard and orders enabled. Menu, inventory, customers, marketing, content, analytics, staff, cafe and settings are disabled entries, **not** implemented routes or placeholder pages. No separate supplier/review/loyalty/event routes. No missing target found among enabled static links. Branch selector, notification and settings buttons are inert; header date, identity and cafe are static.

**Data behavior:** custom state/effect hooks, not Query. No stale-response sequencing on rapid filter changes. `api/client.ts` uses fetch with an eight-second timeout. `orders/client.ts` tries real calls first and defaults to mock on thrown errors, including writes; `orders/mock.ts` maintains 12 in-memory fixtures. `orders.real.ts` converts detail 404 to `null` before fallback, so sample list links may open an empty detail. A mock update is not durable. No client sign-in/token integration found.

**Design and accessibility:** `OrderTable`, badges and `EmptyState` are reused; no second complete table implementation found. Repeated status arrays, payment labels/options, local card styles and loading markup can drift. Two Tailwind configs differ; fonts named in CSS, actual delivery **UNKNOWN**. `lang=fa`, `dir=rtl`, focus outlines, labels and scroll wrappers are positive. `AppShell` keeps a fixed right sidebar; `menuOpen` changes the overlay, not sidebar placement. Desktop padding starts at `lg`. Tables require 820/620px, detail timeline stays seven columns. Check narrow screens, long Persian labels and mixed-direction IDs. Pagination arrows lack accessible names; no drawer focus management, expanded state, live status announcements or explicit rejection textarea association found. Browser, keyboard and screen-reader results **UNKNOWN**.

**Extension assessment:** retain shell, route structure and repository interface. Establish real-data/error semantics and reusable interaction patterns before copying these pages to new domains.

## 5. Backend assessment

**Partially implemented.** `AppModule` composes Config, Prisma, Auth, Orders, Common and Events. PrismaService manages connection lifecycle. Real Prisma calls exist, distinct from test doubles. No custom application middleware or interceptors found. `main.ts` configures CORS, validation and optional Swagger (default docs path `/docs` when enabled). Default REST prefix `/api/v1`; Swagger is not a business endpoint.

| Method and relative path | Controller behavior | Intended access |
|---|---|---|
| POST `/auth/register` | Create account and issue token pair | Public |
| POST `/auth/login` | Check credentials and issue pair | Public |
| GET `/auth/me` | Return current identity | Authenticated |
| POST `/auth/refresh` | Reissue pair by current user ID | JWT guard; refresh lifecycle not verified |
| POST `/orders` | Create from items, current user and cafe | Owner, manager, barista, staff |
| GET `/orders` | List with `page`, `limit` (cap 100), `status`; `data` and `meta` | Same four roles |
| GET `/orders/:id` | Retrieve cafe-scoped order | Same four roles |
| PATCH `/orders/:id/status` | Validate and apply transition | Owner, manager, restricted barista |

Evidence: `backend/src/auth/auth.controller.ts`, `orders/orders.controller.ts`, `orders/{dto,services,repositories,policies}/`, `common/common.module.ts`.

- `AuthService` owns credentials and membership upsert (no public membership controller). Global guards handle identity, cafe context and roles; decorators supply request context. No public customer-order flow, product controller or cafe CRUD controller.
- Request DTOs use class-transformer and class-validator. Nest global pipe and custom `APP_PIPE` overlap. Custom pipe passes transformation options to `validate`; type compatibility **UNKNOWN**. Query parameters use manual conversion rather than a complete filter DTO. Catch-all filter constructs status, timestamp, path, message and error.
- `OrderService` reads products through `orderRepository.prisma`, validates availability and quantities, snapshots values, computes totals and emits after persistence. Repeated product IDs are compared to a unique product result count. Modifier input carries IDs/quantities, not priced names as in the contract; no modifier pricing calculation. Order creator and customer currently share `userId`.
- `OrderRepository` loads user/cafe/items, counts and pages separately. `mapToListItem` adds customer; detail/create/status `mapToResponse` omits it despite the shared response type. Rejection reason is persisted but absent from the mapper. No PATCH note endpoint despite client adapter. No explicit fulfillment type or tracking in persistence.
- `events/order-events.ts` dispatches to process-local handlers via promises; no subscribers found. No replay or durable handoff. A handler failure after persistence would not undo the write.

## 6. Database assessment

Evidence: `backend/prisma/schema.prisma`, `migrations/20260919153000_init/migration.sql`, `migration_lock.toml`, `seed.ts`. One PostgreSQL migration, six matching model/table names, three enums (`UserRole`, `OrderStatus`, `PaymentMethod`), seven FKs, 13 explicit indexes including four unique. Seed describes two cafes, six users, products and multiple order states. Database contents, drift and applied migrations **UNKNOWN**.

| Candidate(s) | Existing equivalent or missing relationship |
|---|---|
| User | `User`: unique email and optional external ID, global role, memberships and orders |
| Cafe | `Cafe`: unique slug, contacts, coordinates, JSON hours, active/deleted flags; parent of memberships, products and orders |
| CafeMembership | Explicit user–cafe join, unique pair, active flag, one role per pair |
| Role, Permission | `UserRole` enum only; no configurable role or permission relations |
| Product, ProductCategory | `Product` belongs to cafe; category string, no category entity |
| ProductVariant, ModifierGroup, ModifierOption | Missing; item JSON snapshot is not a catalog relation |
| Order, OrderItem | `Order` references user and cafe; `OrderItem` references order and product and preserves snapshots |
| Payment | Method enum on order only; no transaction, settlement or refund relation |
| InventoryItem, StockMovement | Missing; product availability is not a stock ledger |
| Supplier, PurchaseOrder | Missing; no procurement or receipt links |
| Customer, Review | `User` with CUSTOMER role and order history is a partial equivalent; no cafe-specific customer profile or review relation |
| Discount, Campaign | Numeric order discount only; no rule, redemption or campaign links |
| Event, CafePost, CafeReel | Missing; internal order events are not scheduled cafe events or content |
| StaffShift | Missing; membership is not a shift |
| Notification, AuditLog | Missing; no persisted delivery or actor history |

**Integrity observations:** no duplicate entity tables found. Avoid duplicating identities for staff/customers. User/cafe deletes cascade to memberships, cafe deletes to products, and order deletes to items. Order→user/cafe and item→product deletes are restricted. Hard deletion can remove membership history or line snapshots; agree retention rules first. List excludes deleted orders; scoped detail does not use the same deleted filter.

**Tenant and query design:** tenant ownership is explicit on product/order and indirect on items. Separate order and product FKs do not express a shared-cafe invariant; the creation service filters by cafe. Existing indexes cover membership cafe, product cafe/category, order user/cafe/status/date and item order/product separately. No composite cafe + creation date or cafe + status + creation date index. Evaluate actual plans, active-row selectivity and stable ordering before adding indexes.

**Money and concurrency:** `Decimal(10,2)` permits eight integral digits. Decimal service arithmetic and string transport are valuable; schema default and seed USD conflict with IRT fixtures and unconditional toman formatting with integer truncation. Dashboard uses JS Number. Discounts, fees, currency and ETA originate in request data. Define authoritative pricing, rounding, range and currency policy before migration. Nested order/items creation is one Prisma write, but product lookup precedes it. Transition read/check/write lacks a prior-state condition; concurrent updates need an explicit consistency policy. Page/count queries are not a shared snapshot. No explicit transaction or idempotency protocol found across these steps.

## 7. Security assessment

**Scope:** review of documented protections and evidence needed for release. Severity denotes potential business impact if assurance is absent, not a validated vulnerability. No live security tests, secret inspection or access attempts. Production exposure and effectiveness **UNKNOWN**.

| Priority | Verified control inventory | Required assurance before release |
|---|---|---|
| Critical | `auth/guards/{jwt-auth,cafe-tenancy,roles}.guard.ts` and `common/common.module.ts` establish identity → active membership/active cafe → effective role. Order queries use cafe context; status writes receive the membership role. | Treat Cafe A/B separation as a release gate. Require evidence for list, detail, create and update, including multi-membership users with different roles, inactive membership and item ownership. Mock repository tests are not end-to-end proof. |
| High | `auth.service.ts` uses bcrypt cost 12 and comparison, Passport JWT and a token pair. `jwt.strategy.ts` resolves the user. Refresh controller uses current authenticated ID. | Approve credential/session lifecycle, refresh verification, rotation, revocation, logout and account deactivation policy. Real client sign-in, expiration and renewal behavior **UNKNOWN**. |
| High | Config uses environment variables for signing material and development identity; development mode exists in sample configuration. `.gitignore` covers `.env` and `.env.local`. | Require deployment evidence for production-only identity, required configuration, secret separation, storage and rotation. No production values inferred from examples. |
| High | `main.ts` configures credentialed CORS with `origin: true`. No application rate-limiter integration found. | Document approved origins, TLS boundary and request limits for authentication and writes. Gateway enforcement **UNKNOWN**. |
| High | Order DTOs and service validate subsets of input. Status policy and role checks are separate. | Establish server-owned financial, modifier, quantity and state invariants, and evidence that rejected writes cannot appear as successful fixture changes in production. |
| Medium | `common/filters/http-exception.filter.ts` logs request URL, message and stack; response includes exception text. Order list includes customer email. | Approve public error format, data minimization, redaction, log retention and monitoring. Actual exposure **UNKNOWN**. |
| Medium | DTO allowlisting exists; list filters and pagination have a different validation path. | Require consistent input bounds, nested field errors and predictable HTTP responses. |
| Low (deferred) | No file upload handler found. URL fields are not upload validation. | Upload validation not applicable today; define file, storage access and retention policy before media work. |

`backend/test/orders/order-cafe-authorization.spec.ts` exercises mocked scoping and roles. `auth.spec.ts`, `order-service.spec.ts` and `order-transition.spec.ts` cover service and policy cases. These do not certify the deployed guard chain, database or browser. No critical incident is asserted.

## 8. Business domain gap analysis

Classification is for usable domain scope, not existence of a table or menu item. No domain verified complete end to end.

| Domain | Classification | Evidence / gap |
|---|---|---|
| 1. Dashboard | Partially implemented | Sample-based cards and latest-order table; no authoritative daily metrics |
| 2. Orders | Partially implemented | API, list, detail and transitions; missing creation UI, complete integration and fulfillment semantics |
| 3. Menu | Partially implemented | Product data and seed; no management API or page |
| 4. Inventory | Not implemented | Availability flag only |
| 5. Suppliers and Procurement | Not implemented | No supplier, purchasing or receiving workflow |
| 6. Customers | Needs architectural changes | Creator vs buyer and cafe-scoped history must be defined |
| 7. Reviews | Not implemented | No records or moderation |
| 8. Loyalty | Not implemented | No accounts, accrual or redemption; WALLET is a method label |
| 9. Discounts | Partially implemented | Amount affects totals; no eligibility or redemption rules |
| 10. Campaigns | Not implemented | Disabled marketing navigation only |
| 11. Events | Not implemented | No cafe event scheduling |
| 12. Cafe Profile | Partially implemented | Cafe fields, static shell, no editing workflow |
| 13. Posts and Reels | Not implemented | No content or media lifecycle |
| 14. Staff and Shifts | Partially implemented | Membership roles, no staff management or shifts |
| 15. Analytics | Not implemented | Dashboard summary only, no reporting domain |
| 16. Notifications | Not implemented | Inert header control, no delivery or inbox |
| 17. Settings | Not implemented | Disabled navigation, no preference management |
| 18. Audit Logs | Not implemented | Operational logging is not a durable actor/action trail |

## 9. Existing functionality that must be preserved

- Keep per-cafe membership and role decisions, not a single global staff role. Preserve scoped product availability and order reads/writes. Staff can create/read but not change status; baristas can create/read and perform only confirmed → preparing → ready. Owners/managers still follow legal transitions.
- Preserve `PENDING → CONFIRMED → PREPARING → READY → OUT_FOR_DELIVERY → DELIVERED → COMPLETED`. Rejection only from pending; cancellation through out-for-delivery inclusive. Completed, rejected and cancelled are terminal. Same-state changes denied by server. Pickup behavior requires owner decision, not a silent rule change.
- Preserve item snapshots, nonempty orders, positive integer quantities, nonnegative two-decimal checks, decimal totals (`subtotal − discount + deliveryFee`), string money transport, paginated response metadata and order event meanings.
- Retain Persian RTL formatting, shared table/badges, typed contracts and the client repository seam. Keep fixtures available for explicit demos, distinct from real writes. Preserve test intent and existing migration history.

## 10. Technical debt

| Observation | Consequence / recommended disposition |
|---|---|
| `backend/package.json` declares ESM, `backend/tsconfig.json` emits CommonJS with root `.`; `start:prod` assumes `dist/main.js` while source is `src/main.ts`. Contracts expose import-only ESM with extensionless barrel exports. | Verify actual emitted path and module loading before declaring a working build. No observed compiler error claimed. |
| Both consumers rely on contracts `dist`; root `typecheck` invokes no-emit, `test` does not build contracts. Generated Prisma client not verified. | Specify clean-workspace prerequisites; distinguish build from typecheck. |
| `lib/status.ts` duplicates backend policy and allows same-state transitions. `SNAPPAY` vs `SNAPP_PAY`, divergent payment statuses and optional customer handling. DTO mappers use `any` and client casts. | Agree one wire format and server-authoritative action set; add compatibility checks before expansion. |
| API uses both legacy and flat ESLint files; web skips lint during Next build. Duplicate Tailwind configs; shell and metrics include literal data. | Define independent quality gates and authoritative styling/config sources. |
| Seed cleanup lowercases model names rather than preserving compound Prisma delegate names. No test execution or deployment runbook verified. | Review seed safety in a separately approved disposable environment; never infer production readiness from fixtures. |

## 11. Blocking issues

1. **Reproducibility:** `node_modules` absent at root and workspaces. Build, generated artifacts, route startup, Prisma validation and test execution **UNKNOWN**. Not a confirmed build failure.
2. **Real integration:** no verified web/API routing, identity exchange or explicit active-cafe selection. Fallback obscures errors; mismatched DTOs, unsupported filters and missing note route prevent claiming feature parity.
3. **Release assurance:** tenant boundaries, session policy, error handling, operational safeguards and concurrent writes need independent evidence. No live DB or deployed environment verified.
4. **Business decisions:** unit/currency, financial authority, fulfillment, account vs buyer, dashboard date/timezone and settlement definitions remain **UNKNOWN**. Mobile compatibility is **UNKNOWN**, not permission to modify mobile.

## 12. Recommended architecture

Keep **one NestJS modular monolith and one shared PostgreSQL database**. Cafe Web, future User Mobile App, Barista Panel and Admin Web should consume the same versioned API. Existing panel uses HTTP, no browser Prisma imports found. External mobile behavior **UNKNOWN**. No second backend, per-client database or browser database credentials. Keep Prisma server-side.

Share DTOs, wire enums and generated client-facing types through contracts. Keep business decisions (tenant scope, role, pricing, transitions, allowed actions) in the backend. Define distinct customer ownership, staff membership and administrative permissions before client expansion. Keep display translations and interaction state local. Preserve REST as source of truth; add authorized real-time delivery only if required. Consider durable events, queues, Redis and object storage when concrete reliability, latency or media requirements justify them. No schema or framework replacement recommended.

## 13. Recommended implementation order

**Proposal only, not an approved sprint plan.**

1. Establish reproducible builds, non-writing checks, isolated test data policy and CI baseline.
2. Agree real API routing, identity, tenant context and role assurance; separate demo mode. Verify contracts across web and API.
3. Settle money, fulfillment and customer ownership decisions. Stabilize one complete order workflow including consistency, errors and auditability.
4. Extend catalog and cafe/staff management, then authoritative dashboard metrics. Prioritize inventory/procurement and customer-facing domains with the owner.
5. Gate media, real-time delivery and background processing on agreed operational needs. Include monitoring, accessibility and retention in each release gate.

## 14. Sprint 02 prerequisites

- Owner reviews this report and explicitly approves a bounded next sprint, exclusions and acceptance criteria. Merging documentation is not implementation approval.
- Confirm supported Node/npm, dependency installation permission, contracts/client generation order, API/web routing and an isolated non-production database policy. No production credentials needed for this audit.
- Agree role matrix, tenant selection, session lifecycle, data privacy and explicit fixture behavior. Confirm financial and fulfillment semantics before any persistence changes.
- Define evidence required for clean builds, non-mutating lint, typecheck, API unit and HTTP integration checks, real-data UI states, Persian mobile layout and keyboard use. Any migration requires separate approval and recovery planning.

### Audit method and validation record

Read-only inventory used `git status`, `git log`, `git rev-parse HEAD`, `git ls-remote origin refs/heads/main`, `git ls-files` (including `-s`), `git grep`, `ls`, `wc`, `cat`, `head`, `grep`, `sed`, `cut`, `sort`, `uniq`, `node -v`, `npm -v` and inline Node inspection of manifests/lock. Source counts: four Next page files including redirect, eight business routes, six Prisma models, four spec files with 36 declared cases. Documentation checks compare counts to tracked source, required sections, domain rows, staged scope and whitespace. These are not application tests. No install, `npx`, build, lint, test runner, migration, reset, seed or database command executed. **Stop after Sprint 01.**
