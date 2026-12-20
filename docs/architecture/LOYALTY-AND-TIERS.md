# Loyalty, Tiers & Rewards

Sprint 07 · points economy on top of the finance module: earning from payments, proportional reversal on refunds, manual adjustments, expiry, rewards/redemptions, automatic tier qualification and honest analytics. Customers/segments live in [CUSTOMERS-AND-SEGMENTS](CUSTOMERS-AND-SEGMENTS.md).

## Data

- **`LoyaltySettings`** (1:1 cafe) — `earnRate`, `pointValue`, `minPurchase`, `maxEarnPerOrder`, `pendingDays`, `expiryDays`. Manager-only writes (`PUT /loyalty/settings`).
- **`LoyaltyAccount`** (unique `customerId+cafeId`) — running `balance` plus lifetime counters (`earnedTotal`, `redeemedTotal`, `expiredTotal`, `reversedTotal`). Created on demand under a `FOR UPDATE` row lock: **every** point operation serializes here.
- **`LoyaltyLedger`** — append-only entries `EARN | REDEEM | EXPIRE | ADJUST | REVERSE` with signed `points` (EARN/positive ADJUST > 0; REDEEM/EXPIRE/negative ADJUST/**REVERSE** < 0), `balanceAfter`, optional links (`paymentId`, `refundId`, `orderId`, `redemptionId`, `sourceLedgerId` for child entries), `availableAt`/`expiresAt`. Triggers: `LoyaltyLedger_immutable` (no UPDATE/DELETE) and `LoyaltyAccount_no_negative` (balance can never go below zero, enforced in SQL as well as in `postLedger`).
- **`MembershipTier`** + **`CustomerTierHistory`** — append-only qualification history (`AUTO | MANUAL | EXPIRED` reasons, `validUntil`); the current tier is the newest non-expired row (`currentTiers`). Frozen by `CustomerTierHistory_immutable`.
- **`Reward`** / **`RewardRedemption`** — stock-managed rewards; redemptions `ACTIVE → CANCELLED` (manager only), each with `requestId` idempotency.
- **`CrmOperation`** — shared idempotency ledger (see customers doc).

## Earning and reversal (finance hooks)

`PaymentsService` and `RefundsService` receive `LoyaltyService` by **value** import (`FinanceModule` imports `CrmModule`, which exports it) and call it inside the payment/refund transaction:

- **`onPaymentCompleted(tx, access, {paymentId, orderId, amount})`** — no-op without settings or an attributed customer; otherwise `points = floor(amount × earnRate)` capped by `maxEarnPerOrder`, posted as one `EARN` with `availableAt = now (+ pendingDays)` and `expiresAt` from `expiryDays`. The partial unique index `LoyaltyLedger_cafe_payment_earn_key` (`(cafeId, paymentId) WHERE type='EARN'`) makes a duplicate award impossible; the insert runs in a `SAVEPOINT`, so a lost race becomes a silent no-op instead of a failed payment.
- **`onRefundCompleted(tx, access, {refundId, paymentId, paymentAmount})`** — computes `target = floor(earn × cumulativeRefunded / paymentAmount)` over **all COMPLETED** refunds of the payment, subtracts the magnitude of prior `REVERSE` children (`Math.abs(sum)`) and posts the delta as a **negative** `REVERSE` child of the original `EARN` (`sourceLedgerId`), capped at the entry's un-consumed remainder. Partial refunds accumulate without drift; points already spent can never be taken back below zero. One `REVERSE` per refund is guarded by `@@unique([cafeId, refundId, type])`; multi-refund accumulation per payment is allowed by migration `20261221000000_ledger_earn_partial_unique` (the old full `(cafeId, paymentId, type)` unique swallowed every reversal after the first).

## Manual operations (`/api/v1/loyalty`, manager writes)

- **`POST /points/adjust`** — signed manual correction; negative amounts are allocated FIFO across spendable entries (`fifoConsume`: positive, available, unexpired; per-entry remainder reduced only by its negative children) and posted as one negative `ADJUST` child per slice. Insufficient points → `409 POINTS_INSUFFICIENT`; concurrent full-balance draws serialize on the account lock so exactly one wins.
- **`POST /points/expire`** — expires the un-consumed remainder of spendable-but-expired entries as `EXPIRE` children; idempotent (a second pass returns `points: 0`).
- **Rewards:** `POST /rewards`, `PUT /rewards/:id`, `PATCH /rewards/:id/status`; `POST /redemptions` (staff+) spends via the same FIFO machinery (`REDEEM` children), decrements stock (`409 REWARD_OUT_OF_STOCK`), `POST /redemptions/:id/cancel` (manager) restores points and stock with a compensating `ADJUST`.
- **Tiers:** `POST/GET /tiers`, `PUT /tiers/:id`, `PUT /tiers/reorder` (ids array, `@IsString({each:true})`), `POST /customers/:id/tier` for manual assign/clear. After every posted EARN/REVERSE the service calls `qualifyTier`: the highest tier whose `minSpend`/`minOrders` the customer meets becomes the current tier with a `CustomerTierHistory` `AUTO` row; manual changes write `MANUAL`.

## Reads

- `GET /loyalty/accounts`, `/loyalty/accounts/:customerId` (balance/available/pending + lifetime counters), `.../ledger`, `GET /loyalty/ledger` — all branch-scoped through `allowedBranches`.
- `GET /crm/analytics` (managers) — real aggregates only: totals (customers, active, with orders, with points), points issued/outstanding/redeemed/expired/reversed, tier and segment distribution, top customers by spend, acquisition trend, rates (`averageOrderValue` and friends returned as documented strings) and a `limitations[]` array that names every metric we deliberately do not claim (attribution-based, multi-currency, estimated).

## Panel

5 loyalty pages plus analytics (`/loyalty`, `/loyalty/points`, `/loyalty/rewards`, `/loyalty/redemptions`, `/loyalty/tiers`, `/crm/analytics`) — real data, Persian RTL, `requestId()` on every write, confirm-before-write, manager-only controls hidden by `useCafeRole`.

## Invariants

1. Ledger and tier history are append-only (DB triggers); corrections are new rows only.
2. Balance never negative — checked in `postLedger` and again by the `loyalty_no_negative` trigger.
3. All point mutations take the account `FOR UPDATE` lock first (serialize races).
4. Reversal is proportional, cumulative and capped at the source entry's remainder.
5. Idempotency: one `EARN` per payment, one `REVERSE` per refund, one operation per `requestId`.
