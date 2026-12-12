# Sprint 02 — Core backend, database and authentication

**2026-12-12 · Implemented; acceptance pending native Prisma verification and owner review. Not marked complete.** Working branch `arena/c1c566d0-cofe-os-full`, starting tree `9debf2b` (Sprint 01). No mobile edits, new business modules, second application database, or Sprint 03 changes.

## Delivered

- `backend/src`: validated ConfigModule, Prisma lifecycle, health, auth DTOs/service/controller, JWT/session guards, selected membership context and roles, sanitized errors, versioned REST and browser policy. Removed development identity strategy and unused database cleanup helper. Retained Orders, Events and existing transition rules. Monetary input validation and Decimal conversion at the product boundary are compatible with the integration test runtime.
- `backend/prisma`: additive session table, user status, normalized uniqueness and tenant/date index; relaxed incomplete cafe contact/location fields. Initial migration preserved. No user records removed or rewritten.
- `packages/contracts`: shared account, membership, active cafe, request, session, logout and error types. Node module and workspace build resolution aligned; unrelated order contracts untouched.
- `panel-cofe`: `/login`, `/register`, `/select-cafe`, session gate and authenticated shell with active identity and logout. Persian RTL, local Vazirmatn, shared photo/form layout, accessible validation, password visibility, busy/error/expiry and unavailable membership states. Real API via Next rewrite; no automatic fixture fallback. React Hook Form and Zod used for forms. `public/espresso.jpg` is generated artwork, not a remote runtime dependency.
- Tests in `backend/test/auth`, `backend/test/orders`, `panel-cofe/test`; web Vitest config and npm verification scripts. [Backend and environment](../architecture/BACKEND-ARCHITECTURE.md) · [Auth contract](../architecture/AUTHENTICATION-AND-SESSION.md) · [Tenant rules](../architecture/MULTI-TENANT-SECURITY.md).

## Executed checks

Audit environment: Node 22.22.3, npm 10.9.8. Initial lock mirror was unreachable. Final outcomes below distinguish compiled artifacts from runtime verification.

| Check | Result |
|---|---|
| `npm ci --ignore-scripts --no-audit --no-fund --replace-registry-host=always` | PASS with npm registry override, repeated with updated manifests/lock in a clean temporary directory. `npm rebuild bcrypt --build-from-source` with local Node headers passed. Normal unrestricted postinstall not verified. |
| `npm run prisma:validate` | PASS using bundled Prisma 5.22 WASM validation with engine download paths overridden. Default download blocked. |
| `npm run prisma:generate` | Native mode **BLOCKED**: network access to `binaries.prisma.sh` unavailable. `npm run prisma:generate -w cafe-api -- --no-engine` PASS with local engine path overrides for types/build. Not a native runnable client. |
| SQL and DB readiness | PASS on a fresh, private loopback PostgreSQL 19.0 `cafe_test` only. Applied `20260919153000_init` then `20261212190000_auth_sessions` directly via pg; health returned 200. No reset or seed. Prisma migrate deploy/history **not verified**; no other database targeted. |
| `npm run typecheck` | PASS contracts, backend and panel |
| `npm run lint` | PASS API and web source; independent from Next build |
| `npm test` | PASS 40 backend tests (5 files), 9 web tests (1 file), including prior order policy and service tests |
| `npm run build` | PASS contracts TypeScript, Nest build and Next production build. Native production server boot **UNKNOWN**. |
| `node -r <temporary-adapter> backend/test/auth/postgres.cjs` | PASS 3/3 integration scenarios against compiled Nest and actual test PostgreSQL. Includes token replay revocation, logout, inactive account and membership, customer exclusion, cross-cafe order reads/changes and cookie response boundary. |
| Headless Chromium via temporary Playwright tooling | PASS guest redirect, owner signup, dashboard/order request, logout, login and automatic refresh after removing the test access cookie. Reviewed login at 1440×900 and 390×844. Multi-cafe UI covered by component tests, not live browser. |
| `git diff --check` | PASS |

**Test qualification:** the restricted environment could not fetch Prisma native binaries. For integration only, a separate generated Prisma 5.22 WASM client with the same data model and temporary `driverAdapters` generation option was bound to `@prisma/adapter-pg` in a local Node test loader. This exercised real database writes and transactions, not mock data. The adapter, loader, PostgreSQL binaries, browser tooling and test data are not part of the product. This does not validate native deployment, migration history, upgrades against legacy production data, or external deployment settings.

## Remaining limits and prerequisites for Sprint 03

1. In an authorized environment with native engine access: clean install, Prisma validation/generation, migration status, normalized-email collision review, backup and `prisma:migrate:deploy` against an explicitly approved test DB. Verify existing fixture records survive and check history. Never point deployment tooling at the manually initialized test cluster.
2. Start the standard compiled API without harness, verify health, rerun tests including `test:postgres` and web login/selection/refresh/logout through HTTPS with the intended origins. Confirm external clients adopt the refresh credential contract. Obtain operational approval for rate limits, retention, secrets, monitoring and cookie behavior. No production approval implied.
3. No email/SMS verification, MFA, password recovery, general membership editor, background session purge or distributed rate limiter. No supplier, menu, analytics or payment work. Pre-existing dashboard fixture-like metrics, partial order filtering and fulfillment semantics are not resolved by authentication.
4. Owner must review Sprint 02 evidence, close environment gates and approve the exact next scope within the existing roadmap. **Sprint 03 not started.**
