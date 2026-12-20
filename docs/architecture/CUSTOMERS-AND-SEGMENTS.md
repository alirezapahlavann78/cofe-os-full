# Customers & Segments

Sprint 07 · CRM foundation: the customer directory, order attribution, branch-scoped history and dynamic segments. Loyalty is documented separately in [LOYALTY-AND-TIERS](LOYALTY-AND-TIERS.md).

## Data

- **`Customer`** — per-cafe directory row: `name`, unique-per-cafe `phone` (`NULL` allowed and distinct, so phone-less customers never collide), optional `email`, `tags[]`, `notes`, `status ACTIVE|INACTIVE`, composite FK `(id, cafeId)` everywhere. Created by the CRM migration `20261218100000_crm`.
- **`Order.customerId`** — nullable attribution column added by the same migration with a composite FK `(customerId, cafeId)` → `Customer(id, cafeId)` and an index on `(cafeId, customerId, createdAt)`. Attribution is written by `POST /api/v1/orders` and `POST /api/v1/orders/pos`; an unknown or foreign customer is rejected `404 CUSTOMER_NOT_FOUND` (never silently dropped, never cross-tenant).
- **`CustomerSegment`** — saved condition trees (`{op:'AND'|'OR', conditions:[{field, op, value}]}`), evaluated against real aggregates (order count/spend, points balance, tier, tags, status, recency). Members are always computed live from the database — there is no materialized membership table to drift.
- **`CrmOperation`** — idempotency ledger: unique `[cafeId, requestId]` + request hash + operation + result id. An identical replay returns the stored result (`replay:true`); a different body under the same `requestId` is `409 REQUEST_REUSED`. Writes run inside a `SAVEPOINT crm_op` so a lost unique race degrades into a replay instead of killing the outer transaction.

## Routes (`/api/v1/customers`)

| Route | Role | Notes |
|---|---|---|
| `GET /customers` | staff+ | list `{data, meta}`; `search`, `status`, `tag`, `segmentId`, `sort`, paging |
| `POST /customers` | staff+ | 201, top-level `id`, `requestId` required |
| `GET/PUT /customers/:id` | staff+ read / write | profile + `stats` (live order aggregates: count, spend, AOV, last order, favorite product, preferred branch) + `pointsBalance` + `tierName` |
| `PATCH /customers/:id/status` | **manager** | staff gets 403 |
| `GET /customers/:id/orders` | staff+ | order history with items, totals, payment status and refunds |
| `GET/POST /customers/segments`, `GET/PUT/DELETE /customers/segments/:id` | staff+ read / **manager** write | malformed trees → `409 SEGMENT_INVALID` |
| `GET /customers/segments/:id/members` · `/statistics` | staff+ | live membership preview and counts |
| `GET/POST /customers/:id/tier` | staff+ read / **manager** write | manual tier assignment (clear with `tierId:null`); see loyalty doc |

Baristas and customers have no CRM access (403). Every read and write is cafe-scoped: a foreign cafe asking for one of these ids gets `404`, never another tenant's data.

## Branch visibility

`GET /customers/:id/orders` intersects the caller's `BranchAccess` grants (same helper the finance module uses, `allowedBranches`): owners/managers and staff **without** grants see all branches of their cafe; staff **with** grants see only the granted branches. The suite asserts the counts diverge after inserting one `BranchAccess` row.

## Panel

10 Persian RTL pages on real backend data (no mock fallback):

- `/customers` (list, search, filters, create dialog), `/customers/[id]` (profile, stats, status, orders, manual tier), `/customers/segments` + `/customers/segments/[id]` (condition builder, live members/statistics)
- `/loyalty` (accounts overview), `/loyalty/points` (ledger + manual adjust + expire), `/loyalty/rewards`, `/loyalty/redemptions`, `/loyalty/tiers`
- `/crm/analytics`

Every mutating body carries a client `requestId()` (idempotency), confirm dialogs precede writes, and role-gated controls follow `useCafeRole`. Client validation mirrors the DTOs; entity ids are `cuid()` strings validated as `@IsString() @Length(1,64)` — **not** `@IsUUID` (only the client-generated `requestId` is a UUID).

## Invariants

- Append-only history: `LoyaltyLedger` and `CustomerTierHistory` are frozen by `crm_immutable` triggers (UPDATE/DELETE raise).
- Phone uniqueness is per cafe and NULL-safe.
- Customer deactivation never deletes rows; orders keep their attribution (`ON DELETE RESTRICT`).
- Condition trees are validated server-side (operators whitelisted) before they can touch analytics.
