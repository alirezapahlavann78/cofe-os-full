# Cafe OS backend — Sprint 02

Cafe Web → HTTP `/api/v1` → NestJS modular monolith → Prisma 5 → PostgreSQL. No database client runs in the browser. Future clients share the API. `@cafe/contracts` publishes types and runtime constants. The API and contracts now compile as CommonJS; contracts expose a default resolution path for Node, with declarations for both consumers. Build contracts before consumers. The web app still uses Next App Router. No new service, queue or realtime dependency.

## Request path

`backend/src/main.ts` boots `AppModule`. The global config module validates settings before serving. Bootstrap configures the version prefix, credentialed origin list, browser write checks, no-store policy, optional non-production Swagger and shutdown hooks. `PrismaService` connects at initialization and disconnects during shutdown. `GET /api/v1/health` is public, runs `SELECT 1` and returns `{ok:true}` or a generic 503. It never returns a connection string.

`CommonModule` installs JWT → cafe context → roles, one allowlisting DTO pipe with explicit transforms, and a generic HTTP exception filter. Errors carry `{statusCode,message,timestamp}`; 5xx logging is limited to a failure event and status. Do not log requests, response bodies, credentials, cookies, connection strings or JWTs at proxies. Existing order services, repository, transition policy and process-local events remain. List, detail and updates exclude soft-deleted orders. No change to the order status graph.

## Environment

Use the workspace examples as templates, never commit actual `.env` values. The API reads process variables and `backend/.env.local`, `backend/.env`. Ensure the Prisma CLI receives the same `DATABASE_URL` explicitly, not just `.env.local`.

| Variable | Requirement |
|---|---|
| `NODE_ENV` | Explicit `development`, `test` or `production`; test binds loopback. Use production with HTTPS in deployment. |
| `DATABASE_URL` | PostgreSQL URL for the authorized environment. Use least privilege and deployment-appropriate TLS. |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Two independent high-entropy random signing keys, each at least 32 characters. Inject through secret management. |
| `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | 1–60 minutes (`15m` default) and 1–30 days (`7d` default). |
| `CORS_ORIGINS` | Comma-separated exact browser origins, no paths/trailing slashes/wildcards. Include the **panel** origin even with proxying. HTTPS only in production. |
| `PORT`, `API_PREFIX`, `API_VERSION` | Defaults `4100`, `api`, `v1`. Keep defaults for the current panel routes. |
| `SWAGGER_ENABLED` | Optional `true`/`false`; disabled by default, never enabled in production. |
| `API_INTERNAL_ORIGIN` | Next server rewrite target before build, default `http://127.0.0.1:4100` on the server only. Set to internal Nest origin for separate hosts. |
| `NEXT_PUBLIC_API_BASE` | Empty for relative same-origin requests (recommended). Otherwise same-site API origin without path or trailing slash. Public build value; never include secrets. |

## Database rollout and local start

Use Node ≥22, npm, and an approved isolated development/test database. Verify the target **before** any migration. No reset, seed, push-schema or manual data cleanup is required. Existing `seed` includes data cleanup and is **not** part of this workflow.

1. Back up existing development data and verify restoration separately. Check migration history (`prisma migrate status` from the API workspace). If a nonempty database has no matching baseline, stop for review. Before indexing, check for collisions without returning email values: `SELECT count(*) FROM (SELECT 1 FROM "User" GROUP BY lower(btrim(email)) HAVING count(*) > 1) conflicts;`. Resolve nonzero results with the owner; never silently merge accounts.
2. `npm ci --replace-registry-host=always` uses npm's registry instead of the legacy lock mirror. Requires access to Prisma native artifacts and bcrypt binaries or native build tools. Then `npm run build -w @cafe/contracts`, `npm run prisma:validate`, `npm run prisma:generate`.
3. Only for the explicitly selected dev/test target: `npm run prisma:migrate:deploy -w cafe-api`. Review history again. The original migration is unchanged. `20261212190000_auth_sessions` runs in a transaction, adds user active state, a normalized functional unique email index (SQL-only, preserve during later migrations), the session table with user FK and expiry/revocation/hash indexes, and `(cafeId,createdAt)` for orders. Existing unique membership pair is retained. Address, coordinates and phone become optional for onboarding. No existing rows rewritten or removed by the migration. Schedule index locks appropriately. On failure stop and review history and transaction outcome; plan forward repair, never reset.
4. Run `npm run start:dev -w cafe-api` and `npm run dev -w cafe-web` in separate terminals. Verify health and register a new test cafe owner. For compiled checks use `npm run build`, `npm run start:prod -w cafe-api`, `npm start -w cafe-web`.

Production migration approval, native verification and managed secret provisioning are separate gates. See [verification report](../sprints/SPRINT-02-REPORT.md).
