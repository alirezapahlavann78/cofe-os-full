# Tables and QR · S04

The panel manages tables and QR codes together at `/tables`. All private API paths below are relative to `/api/v1` and require the selected active membership.

- `GET /tables` returns ordered tables including section, capacity, active flag and `orders` containing at most one active order ID. Only owners/managers receive the current QR token. No reservation state.
- `POST /tables`, `PUT /tables/:id`: owner/manager, full `TableInput` (name, description, section, capacity 1–1000, isActive, sortOrder). Section is a label, not a separate floor entity. Deactivating an occupied table returns 409. Successful deactivation clears the QR token.
- Assignment occurs only via [POS checkout](POS-AND-ORDER-CHANNELS.md). A composite FK binds table and order cafe. A SQL CHECK requires a table exactly for DINE_IN. Partial unique index `one_open_ticket` allows one nondeleted, nonterminal order per cafe/table. Conflicting concurrent claims cannot both commit. Occupancy is derived, never edited separately. COMPLETED, REJECTED and CANCELLED release it automatically while retaining the historic association.
- `POST /tables/:id/qr` (owner/manager) with `{issue:true}` creates or replaces a cryptographically random 32-byte hex token; `{issue:false}` revokes it. Response `{token:string|null}`. The token is stored so a manager can reprint it. The panel generates the preview and SVG locally using qrcode.react; no third-party QR service. Use the intended public HTTPS panel origin when printing.

## Public read-only contract

`/m/<token>` is a minimal Next view using `GET /api/v1/public/menu/<token>` without credentials. No internal IDs in the link. Invalid, inactive, unknown or revoked links return API 404. The query requires both an active, nondeleted cafe and active table. It projects only the cafe name, visible category display fields, active available product display fields, public prices, available variants and enabled modifier groups/options. No table metadata, SKU, private IDs, notes, membership, orders or staff. There is no public cart or submission. Responses are no-store. Revocation affects subsequent requests, not previously displayed or saved copies. Anyone with the link can read the public menu. Redact token paths from ingress logs and apply rate limits before public deployment.
