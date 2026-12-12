# Authentication and sessions

## Contracts

See `packages/contracts/src/auth.ts` for shared shapes. All paths relative to `/api/v1`. The browser sends `X-Cafe-Client: web`, includes credentials and uses JSON. Browser responses never contain token values.

| Method/path | Input | Success |
|---|---|---|
| POST `/auth/register` | `RegisterRequest`: email, password, name, optional phone and cafeName | 201 `SessionResponse` |
| POST `/auth/login` | `LoginRequest`: email, password | 200 `SessionResponse` |
| GET `/auth/me` | Access cookie or bearer; optional `X-Cafe-Id` | 200 `CurrentUser` |
| POST `/auth/refresh` | `{}` with refresh cookie, or native `RefreshRequest` with refreshToken | 200 `SessionResponse` |
| POST `/auth/logout` | `{}` with cookies or native refreshToken / access bearer | 200 `{ok:true}`, idempotent clear |

`SessionResponse` is `{user}`. Safe profile: id, email, name, active memberships (`cafeId`, `cafeName`, `role`), optional active cafeId and effective roles. For non-browser clients without browser origin, cookie or web marker, successful token-issuing endpoints return `NativeSessionResponse` with the same user plus accessToken and refreshToken. Store those only in secure client storage. Refresh now requires the refresh credential, **not** an access token. Old JWTs without a session must sign in again. Errors use `ApiFailure` (400 invalid request, 401 invalid identity/session, 403 forbidden context, 409 duplicate, generic 5xx). Panel displays local Persian messages.

## Registration and login

Validate DTOs, trim and lowercase email, reject unrecognized properties. PostgreSQL enforces normalized uniqueness even on concurrent inserts. Passwords require at least eight characters and at most 72 UTF-8 bytes for bcrypt, cost 12. No password normalization. Phone is optional profile data, not an alternate sign-in. Unknown login and incorrect password return the same error; missing accounts still incur a bcrypt comparison. Duplicate registration is a conflict, so signup can disclose that an address is registered.

Panel registration requires cafe name. One transaction creates a user, new cafe with generated unique slug and empty opening hours, owner membership and first session. Omitting cafe name at API level creates only a customer account and session. No self-assignment to an existing cafe. Email/SMS verification, recovery and MFA are **not implemented**.

## Session lifecycle

1. Issue separate HS256 access and refresh JWTs with user ID, session ID and token purpose. Refresh also has a new random ID each issuance. A single `Session` stores only the SHA-256 digest of the current high-entropy signed refresh credential, with an absolute expiry. No plaintext token is stored. Independent sign-ins create independent sessions.
2. Passport verifies the access signature and expiration. Each protected request reloads active account, non-revoked unexpired session and active cafe memberships. Disabled/deleted users cannot continue with old claims.
3. Refresh verifies the distinct signature and type, expiry, account and matching live session. Constant-time digest comparison and a conditional database update rotate exactly one current digest. A validly signed but superseded token or lost concurrent update revokes that session; the transaction commits **before** returning 401. The original absolute expiry is not extended. Concurrent clients must serialize rotations. The panel coalesces in-flight refresh and uses Web Locks where supported. A lost response or simultaneous use in unsupported browsers may require login again.
4. Logout revokes the identified session and clears web cookies. Expired or revoked sessions are excluded even if a cookie remains. Old digests are replaced on rotation. Expired rows remain inert; no automatic physical purge is deployed. Set an approved retention period and operational cleanup job before long-running deployment. Invalid/missing credentials clear browser state without identifying another session.

## Web boundary

Host-only `HttpOnly`, `SameSite=Lax`, `Secure` in production. Access path `/api/v1`, refresh path `/api/v1/auth`. Prefer first-party HTTPS. Credentialed CORS uses explicit origins. Browser writes require a trusted Origin and non-simple `X-Cafe-Client: web` header; preserve these through the proxy. No secrets in client bundles, local storage or session storage. The panel stores only a cafe selection hint per tab. `SessionGate` withholds protected client content until `/me`; authorization remains server-side. Do not put private server-rendered data into this client gate. On 401 the client rotates, retries once and returns to login on rejection. Network failures are not authentication successes. Third-party iframe cookie restrictions may require opening the panel in a separate tab.

Before exposure to public traffic configure ingress rate limits, TLS, redacted monitoring and secret rotation. No distributed throttling or verification provider is claimed.
