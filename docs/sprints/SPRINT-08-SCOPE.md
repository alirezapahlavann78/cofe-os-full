# Sprint 08 — Staff & Shift Management

**Status:** In progress · **Base:** `main` at `e33b18bbba7387c1e0ccddbaa8c28f39ff9b832f`

## Why this sprint

The repository audit shows that the platform already has cafe memberships, role guards, branches and branch-scoped access, but no staff-management or staff-shift module, API routes, panel routes or staff-shift data model. The Sprint 01 audit explicitly identified `StaffShift` as missing. Sprint 03–07 added operational, inventory, finance and CRM capabilities without adding workforce management.

The repository does not contain a detailed approved Sprint 08–11 breakdown or a Master Execution Board. This scope is therefore the smallest coherent next operational module selected from the verified repository gaps; it does not claim to reproduce an undocumented roadmap.

## In scope

1. **Staff directory**
   - Read cafe staff from existing `CafeMembership` and `User` records; do not create a duplicate employee identity model.
   - Manager/owner can add an existing registered user to the current cafe by normalized email.
   - Manager/owner can update an eligible staff member's cafe role and active membership status.
   - Prevent self-demotion/deactivation and prevent changing/removing the final active cafe owner.
   - Do not expose password hashes, session tokens or private authentication data.

2. **Branch access**
   - Manager/owner can assign and revoke existing `BranchAccess` grants.
   - Validate that every branch belongs to the active cafe.
   - Preserve the existing meaning: no grants means cafe-wide access; once grants exist, the staff member is restricted to granted branches.

3. **Shift scheduling**
   - Add cafe-scoped, branch-aware staff shifts linked to existing `CafeMembership`.
   - Managers can create, edit, cancel and list shifts; staff can read their own shifts.
   - Validate start/end ordering, branch/cafe ownership, active membership and role eligibility.
   - Provide manager schedule views and staff personal upcoming/past shift views.
   - Keep shift state transitions explicit and auditable.

4. **Panel**
   - Add Persian RTL staff directory, staff detail/branch access and shift schedule pages using the existing panel shell and shared API conventions.
   - Use real backend data only, explicit loading/error/empty states, confirmation before consequential writes and `requestId` idempotency for write DTOs.

5. **Verification and documentation**
   - Add backend and panel tests for role boundaries, cafe isolation, branch isolation, invalid membership/branch references, idempotent replay and shift lifecycle.
   - Document endpoints, permissions, data invariants and limitations.
   - Update `docs/PROJECT-STATUS.md` and add `docs/sprints/SPRINT-08-REPORT.md` with actual evidence only.

## Out of scope

- Payroll, wage calculation, tips, tax, leave management and HR documents.
- Biometric attendance, GPS/geofencing or device integrations.
- Push notifications, SMS/email invitations and external identity providers.
- Mobile app changes.
- Fixing pre-existing defects in orders, inventory, finance, CRM or authentication.
- Native Prisma / production deployment remediation and broad release-readiness work; record these as existing gates for the later post-sprint stabilization phase.
- Any Production DB operation, reset, manual SQL execution against a persistent environment or destructive data change.

## Acceptance criteria

- Staff and shifts are always scoped to the authenticated cafe; cross-cafe IDs never disclose data.
- Role and branch permissions are enforced server-side, not only hidden in the panel.
- Existing `User`, `CafeMembership`, `Branch` and `BranchAccess` are reused; no duplicate identity or role system is introduced.
- A manager cannot deactivate/demote the final active cafe owner or themselves through this module.
- Shift creation/update rejects invalid date ranges, inactive/non-staff memberships and foreign branches.
- Identical `requestId` + payload replays the original result; changed payload returns `409 REQUEST_REUSED`.
- Tests, typecheck, lint and builds are run where the environment permits; anything not run is reported as NOT RUN/BLOCKED, never PASS.
- No unrelated bug-fix changes are included.

## Existing constraints carried forward

- Native Prisma engine download and Prisma-managed migration execution have remained blocked/unverified in prior sprint reports.
- Prior SQL verification used disposable local databases only and does not certify deployment migration history.
- S07 browser smoke was not rerun; Chromium evidence is limited to S06.
- `docs/PROJECT-STATUS.md` is stale relative to current `main`: its header names `677eee8`, while current `main` is `e33b18b`. This documentation drift will be corrected in the S08 status update, without changing unrelated code.
