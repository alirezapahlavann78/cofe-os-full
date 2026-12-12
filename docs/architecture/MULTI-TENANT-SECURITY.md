# Cafe membership and authorization

`CafeMembership` has a unique `(userId,cafeId)` pair, one role, `isActive` and timestamps. Reactivation must use the existing pair. Global CUSTOMER identity does not imply management permission. A user can hold different cafe roles simultaneously. Owner authority comes from membership, not registration input or global role.

1. JWT strategy reloads the user, current session and active memberships in active non-deleted cafes. Only four management roles enter the membership list. No development login bypass.
2. Protected handlers require cafe context by default. `@AccountScope()` permits authenticated `/auth/me` without one. `@Public()` marks health and credential handlers; refresh and logout handle their own session credentials.
3. `CafeTenancyGuard` reconciles `X-Cafe-Id`, route, query and body cafe IDs. They must agree, and identify an authorized membership. A single membership may be implicit; multiple require selection. `/select-cafe` validates via `/auth/me` and keeps only the identifier in tab storage. The server resolves it again on every request. No active membership means no panel operations.
4. `RolesGuard` uses only the selected role. `@CurrentUser`, `@CurrentCafe` and `@CurrentCafeMembership` supply trusted request context. Order creation uses the authenticated user and products of the authorized cafe. List, detail and status writes use cafe scope; wrong resource IDs return 404, disallowed cafe selection 403. Existing transition policy still applies.

| Membership | List/detail | Create orders | Status changes |
|---|---|---|---|
| CAFE_OWNER | Yes | Yes | All valid transitions in own cafe |
| CAFE_MANAGER | Yes | Yes | All valid transitions in selected cafe |
| BARISTA | Yes | Yes | CONFIRMED → PREPARING and PREPARING → READY only |
| CAFE_STAFF | Yes | Yes | No |
| CUSTOMER / none / inactive | No | No | No |

Owner onboarding provisions the initial cafe and its owner. Ownership is the intended boundary for future cafe/membership administration; no general staff-management API or dynamic permissions added. Existing order action visibility is not a security boundary. Enforcement is application-level, not PostgreSQL row-level security. A membership change takes effect on the next authenticated request; in-flight operations are not cancelled.

## Verification

`npm test -w cafe-api` runs guard, service and policy tests. For real HTTP tests configure an isolated `NODE_ENV=test` API on `127.0.0.1:4100`, `CORS_ORIGINS=http://localhost:3000`, and an already migrated disposable `postgresql://…@127.0.0.1:PORT/cafe_test` (no query parameters). Export the same environment to the test process. Confirm **both** the API and test client use this target before `npm run test:postgres -w cafe-api`. The opt-in suite inserts random fixture accounts and orders; it only deactivates its own newly created fixtures, never resets or truncates. It checks cross-cafe reads, writes, selection, product ownership, customer access, inactive memberships, differing roles, account status, rotation, logout and browser boundary.
