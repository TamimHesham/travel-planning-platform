# Current Task 1 integration

The Task 1 integration patch activates concrete account, provider, notification,
audit and booking-inspection routes. See `docs/task1/TASK1-INTEGRATION.md` at the
repository root for the current implementation and outstanding live checks.
The planning-only descriptions below document the earlier independent Task 8
snapshot. Their blocked status must not be used to describe the active routes.

# ACC-14 Administrative account listing

Authoritative source: `Final_ SP1_Reviewed_Requirements.xlsx`, Mandatory ACC-14:

> The system shall allow an admin to view a paginated list of all accounts
> (name, email, role, status, registration date) and to search by name or email
> and filter by role and status.

Dependency: ACC-04. Mandatory GEN-05 sets page size to 10.

## Internal listing service

`AdminService.listAccounts({ search?, role?, status?, page? })` is read-only.
The admin module reuses Member 1's exact `UserSchema`, `UserRole` and `UserStatus`
via Mongoose model injection. No account schema, user service or role definition
was changed. The existing `UsersService` has no listing method, so this Task 8
service reads the existing model directly instead of adding one there.

- All accounts are eligible, including admins, suspended and deleted accounts;
  there is no implicit role/status exclusion.
- `search` is a case-insensitive literal substring of email or full name
  (`firstName + ' ' + lastName`), with surrounding whitespace ignored. Regex
  metacharacters are escaped. Empty/whitespace-only search imposes no restriction.
  A 200-character search limit is a local input bound, not a workbook rule.
- `role` and `status` are exact filters using only Member 1's existing enums.
  Role/status conditions combine with the name/email search.
- `page` defaults to 1. Page size is always 10, with newest registration first and
  ID descending as the tie-breaker. Unknown fields and invalid pages are rejected.
- Responses contain `{ items, total, page, pageSize: 10, totalPages }`.
  Each item contains only `{ id, name, email, role, status, registrationDate }`.
  Registration date maps to the owner's Mongoose `createdAt` timestamp. A legacy
  record missing that timestamp returns null rather than an invented date;
  any historical-data correction belongs to the account owner and needs approval.
- A database inclusion projection and an independent response allowlist exclude
  password hashes, tokens, consent/login internals and any future extra fields.
  No account writes or client-supplied projections/sorting are supported.
- Count and data queries use identical filters. Empty results have zero total
  pages; out-of-range pages return empty items. Read failures propagate.
  Count and list are separate reads, not a transactional snapshot.

## Route activation blocked

Member 1's authentication/admin-role guards are absent from this checkout.
`AdminController` intentionally has no HTTP handlers. No unrestricted listing
route, replacement authentication system or temporary authorization bypass exists.

When those guards are supplied, the separately approved integration should expose
`GET /api/admin/accounts`, require an authenticated active administrator, validate
`ListAccountsDto` query input, call `listAccounts` and document
`AccountListingPageDto` as the response. Verify unauthenticated and non-admin
requests are rejected before reading any accounts. Live role and Swagger UI tests
are blocked until that integration. Swagger DTO models are implemented and their
OpenAPI generation is tested offline, without changing the shared bootstrap.

## Offline checks

From `backend`:

```text
node --experimental-vm-modules node_modules/jest/bin/jest.js --config src/admin/jest.config.cjs --runInBand --no-cache
node_modules/.bin/tsc --project tsconfig.build.json --noEmit --incremental false
node_modules/.bin/tsc --project tsconfig.json --noEmit --incremental false --rootDir .
```

The local configuration avoids the existing shared Jest TS5011 `rootDir` blocker.
VM modules are needed for the installed Nest ESM packages on local Node 24.
Tests replace the User model, never import `AppModule`, read environment files,
connect to MongoDB, or start an HTTP listener. They validate generated MongoDB
filters/projections and response behavior; actual MongoDB search execution,
existing record timestamps and production query performance remain unverified.

## ACC-13 moderator creation: validation implemented, creation blocked

Mandatory ACC-13 in the official workbook states:

> The system shall allow an admin to create a hotel or airline moderator account
> (name, email, role) linked to exactly one hotel or airline, with a temporary
> password set by the admin. The moderator must change the password on first login.

Dependencies: ACC-04, FLT-01 and HTL-01.

`ModeratorCreationService.createModerator(input)` currently validates input,
checks normalized email uniqueness through the existing
`UsersService.findByEmail`, then **throws ServiceUnavailableException without
writing an account**. Duplicate emails produce ConflictException and invalid
input produces BadRequestException. It never returns a created-account response.
No POST handler is exposed.

Request fields are `firstName`, `lastName`, `email`, `password`, `role`,
`providerType` and `providerId`. Names and emails are trimmed; emails are
lowercased. Passwords are not trimmed. The password is the administrator's chosen
temporary password. Name/email/password validators are inherited from Member 1's
`RegisterDto` using `PickType`; registration is not invoked and consent is not
fabricated. Passwords are write-only in Swagger and excluded from class-to-plain
serialization. Errors contain field names, not raw inputs or password values.
Do not log request bodies.

The request reuses only the owner's existing `moderator` role. A separate
**request discriminator**, `providerType: airline | hotel`, expresses the intended
moderator category and `providerId` accepts exactly one MongoDB ID. Extra
`airlineId`, `hotelId`, provider arrays, client hashes, account status and
password-change flags are rejected. This does not add role definitions, persist
an assignment, verify provider existence or implement provider authorization.
The workbook's airline/hotel-specific moderator behavior remains blocked until
the owner supplies the persistent role/assignment contract.

Missing interfaces:

| Owner                                       | Missing dependency                                                                                                            |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Member 1                                    | Compatible moderator creation with role/provider assignment and secure password handling; only traveler creation exists today |
| Member 1                                    | First-login password-change state and enforcement; authentication and admin-role guards                                       |
| Airline module owner (Member 2 integration) | Exported read-only airline existence/identity lookup; local service is empty                                                  |
| Hotel module owner (Member 3 integration)   | Exported read-only hotel existence/identity lookup; local service is empty                                                    |

Hashing exists only inside `AuthService.register`, not as a reusable compatible
creation interface. `UsersService.createUser` accepts a precomputed hash but
does not accept role/assignment/password-change fields. Neither can currently
create an ACC-13-compliant moderator. Task 8 does not copy hashing, create a new
account schema, change the login flow or insert an ordinary user as a fallback.

Before enabling creation, agree the owner interfaces and map the request's
category to the owner's authoritative roles/assignment model. Verify provider
existence through its owner, use the owner's secure creator, guarantee exactly
one persistent assignment and force password change at first login. The email
precheck does not replace race-safe unique-email handling in that creator.
Translate actual duplicate-email persistence errors to conflict once available.
Wire `POST /api/admin/moderators` only with the owner's authentication/admin
guards and document `CreateModeratorDto` / `CreatedModeratorResponseDto` in
Swagger. The response model contains only safe account/assignment fields and a
password-change-required indicator; it is a future contract, not evidence of
successful creation today. These integration changes require separate work.

The existing admin offline test command also runs the ACC-13 tests. Owner APIs
and the User model are mocked; no password hashing, account writes, provider
lookups, database connections or HTTP listeners are performed.

## ACC-16 registered-user suspension/reactivation

Mandatory ACC-16 in the official workbook states:

> The system shall allow an admin to suspend and reactivate registered users
> (for example, for abusive content). Suspended users cannot log in, their existing
> bookings remain valid, and their content stays visible unless hidden through
> GEN-10.

Its dependency is ACC-14. It specifies no mandatory reason or client timestamp.

`RegisteredUserStatusService.prepareUserStatusChange(actorId, { targetId }, action)`
is an internal **read-only plan**, not an account mutation or an HTTP endpoint.
`actorId` must come from Member 1's authenticated principal, not a request body.
It validates IDs and the suspend/reactivate operation, then uses the existing
`UsersService.findById` to verify an active administrator and read the target.
Checking current account data does not authenticate the supplied identity and
does not replace Member 1's guards.

- Targets must have the owner's `traveler` role. Admin and moderator targets are
  rejected; moderator suspension is ACC-15 and is not implemented here.
- Suspension plans only `active -> suspended`; reactivation plans only
  `suspended -> active`. Deleted accounts are not reactivated through ACC-16.
- Invalid actor context or inactive/non-admin actors return forbidden; missing
  targets return not found. Invalid input returns bad request.
- Repeated suspension/reactivation returns conflict, with no side effects. This
  is a documented local transition policy; the workbook does not specify a
  repeated-request response. Current state is read again for every plan.
- Extra status, actor, reason and timestamp fields are rejected. No account,
  booking or content data is changed. Target objects are not mutated in memory.
- Plans contain target ID, previous/next status and an audit payload using the
  existing GEN-07 action/target enums and `RecordAuditLogDto` contract. There is
  no timestamp or claim of a completed operation. `AuditLogsService.record`
  generates its server timestamp only when a real successful action is recorded.

`suspendUser(actorId, { targetId })` and `reactivateUser(actorId, { targetId })`
perform these checks but then **throw ServiceUnavailableException**. Member 1's
service has no suspension/reactivation persistence interface. Task 8 does not
write the User model directly or misuse login-lockout methods as suspension.
No successful audit entry is written for a blocked, invalid or repeated request.
The safe success response DTO is for future integration only; no operation
currently returns it. No new audit HTTP or status-change HTTP handler was added.

Remaining integration belongs to Member 1 and the later Task 8 wiring:

1. Supply authentication/admin-role guards and a compatible owner account-status
   update interface. Existing login checks non-active status; actual suspension
   and login behavior still require end-to-end verification after persistence.
2. Persist with an expected-current-status/role condition, so races between the
   read-only plan and the write cannot change a deleted or differently classified
   account. A plan is not a concurrency guarantee or permission token.
3. Coordinate status persistence and `AuditLogsService.record(plan.audit)` with
   transaction/session support or an explicit recovery strategy. Never log a
   successful change before persistence or silently ignore audit failure. Audit
   recording remains blocked along with status persistence.
4. Add guarded `PATCH /api/admin/accounts/:id/suspend` and
   `PATCH /api/admin/accounts/:id/reactivate`, deriving action from the route and
   actor ID from the verified principal. Map the route ID to `targetId` and
   document `RegisteredUserStatusResponseDto` in Swagger.
5. Verify login restrictions while bookings remain valid and content stays
   visible. Do not add booking cancellation, content hiding or provider changes.

ACC-16 offline tests run with the same admin test command. Owner APIs/models are
mocked; tests include invalid input, actor/target restrictions, nonexistent and
deleted accounts, repeated requests, both permitted plans, compatible audit
payloads, blocked persistence, lookup failures and safe Swagger models with no
exposed paths. Live persistence, audit atomicity, role enforcement and preservation
of real bookings/content remain unverified. No shared database was accessed.

## ACC-15 moderator and provider status operations

Official Mandatory ACC-15 requires administrator suspension/reactivation of
moderator accounts and, separately, deactivation/reactivation of a hotel or
airline. Suspended moderators cannot log in. Deactivated providers are hidden
from search and cannot be booked; existing Confirmed bookings remain valid.
Affected parties receive an in-app notification. Dependencies are ACC-13 and
GEN-01. PDF sections 6.1, 6.7 and 8.2 confirm the separation and notification rule.

`ModeratorProviderStatusService` reuses only existing `UsersService.findById`
and owner role/status enums. No owner module interfaces were recreated.

- `prepareModeratorStatusChange(actorId, { targetId }, action)` is a read-only
  plan for `active -> suspended` or `suspended -> active`. It checks a current
  active administrator and a moderator target. Missing targets are not found;
  admin/traveler targets are forbidden; deleted/repeated states conflict.
  Conflict for repeats is a local policy, not a workbook-specified HTTP result.
- It prepares a GEN-07 moderator audit payload and marks the required in-app
  notification. No provider lookup/change occurs: suspending a moderator does
  not deactivate the provider, and reactivating one does not reactivate it.
- `suspendModerator` / `reactivateModerator` validate and plan, then throw a
  blocked-integration error. Missing status persistence and notifications are
  not bypassed. No audit success or notification is falsely recorded.
- `deactivateProvider` / `reactivateProvider` validate `{ providerType, providerId }`
  and the active administrator, then stop at the missing provider lookup. They
  do not read/change moderator status, assume provider existence, accept a
  client-provided activity state, or cancel any booking.

`planProviderStatusTransition(actorId, target, currentActive, action)` is a
separate **pure internal policy**, tested using synthetic trusted snapshots.
It is not an authorized provider lookup/update API. Its caller must already have
verified the administrator and obtained existence/activity from the provider
owner. `currentActive` is a normalized boolean policy value, not a new persisted
schema field or request parameter. Unknown state is rejected, not defaulted.

For either airline or hotel, the policy permits true-to-false deactivation and
false-to-true reactivation; repeats conflict. Plans contain provider-level
search/booking eligibility, confirmed-booking preservation, a compatible GEN-07
audit payload and the required notification intent. Reactivation restores only
the provider-level gate: individual flight/room status, availability and other
owner rules still apply. These fields express requirements, not executed effects.
No booking/content/provider/account model is mutated by the policy.

Requests contain target identity only, never actor IDs, arbitrary statuses,
reasons, timestamps or combined moderator/provider changes. Actor IDs must come
from Member 1's verified principal. Current-account checks do not authenticate
an identity or replace guards. No ACC-15 HTTP handlers are registered. DTOs
include safe future Swagger request/response models; no success model is returned
by any blocked operation.

| Owner                               | Missing interface / integration                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Member 1                            | Moderator status update with concurrency checks; authentication/admin guards; final role contract and login restriction verification |
| Member 2 / airline owner            | Airline lookup/activity mapping and update; provider-level search/booking enforcement without invalidating Confirmed bookings        |
| Member 3 / hotel owner              | Hotel lookup/activity mapping and update; provider-level search/booking enforcement without invalidating Confirmed bookings          |
| Member 5 / notification owner       | In-app notification API and affected-party recipient resolution for moderator/provider changes                                       |
| Task 8 after owner interfaces exist | Coordinate mutation, existing AuditLogsService.record and notifications with transaction/recovery support, then wire guarded routes  |

Future routes follow PDF section 8.2:
`PATCH /api/admin/accounts/:id/suspend`, `/reactivate` for moderator targets,
and `PATCH /api/admin/providers/:type/:id/deactivate`, `/reactivate`, where type
is hotel or airline. Do not reinterpret ACC-16 traveler operations as moderator
operations or silently couple account/provider status. Require the owner guards
before exposing routes and derive actor/action from trusted context/route.
Recheck current role/activity atomically on writes; plans are neither permission
tokens nor concurrency guarantees. Do not swallow audit or notification failures
or report success for incomplete mandatory effects.

Offline tests exercise moderator validation/transitions, both provider policies,
separation, authorization assumptions, repeated/deleted states, audit payloads,
notification intent and blocked operations. No provider persistence, search
hiding, booking rejection, real Confirmed-booking preservation, moderator login
enforcement, actual audit/notification writes or live role/Swagger UI behavior
has been verified. Provider-not-found checks cannot run until owner lookups exist.

## ACC-07a administrator-assisted password reset

Official Mandatory ACC-07a states:

> The system shall allow an admin to reset a user's or moderator's password to
> a temporary password. The account must set a new password that meets the
> password rules at its next login.

Dependencies: ACC-04, ACC-14. PDF section 6.1 marks admin-assisted reset as
mandatory; section 8.1 lists `POST /api/admin/users/:id/reset-password`. This is
not the optional email-based ACC-07 forgotten-password flow.

`AdminPasswordResetService.preparePasswordReset(actorId, { targetId, password })`
validates a read-only workflow plan. `targetId` is intended to come from the
route; `actorId` must come from Member 1's verified principal, never the body.
The service uses existing `UsersService.findById` reads to require an active
administrator and an existing user/moderator target. It neither authenticates
identities nor replaces the missing owner guards.

`AdminPasswordResetDto` inherits only the owner's `RegisterDto.password`
validators with `PickType`: minimum 8 characters, at least one letter and digit,
and the owner's existing 128-character maximum. No hashing or password-management
implementation is copied. Passwords are not trimmed, are write-only in Swagger,
have no examples, and are excluded from class-to-plain serialization. Rejected
requests produce field names without values or raw validator targets. Do not
log request bodies. Unknown fields, client hashes and client-controlled
password-change/status flags are rejected.

The owner's existing traveler and moderator roles are eligible. Active and
suspended targets can be planned; resetting a password does not reactivate a
suspended account. Deleted targets conflict; admin targets (including self-reset)
are forbidden through this flow. These eligibility choices preserve current
account status; ACC-07a does not specify detailed status eligibility or an admin
account recovery flow. Confirm the choices with Member 1 before live activation.

Plans contain only target identity/role/current status, a required-next-login-
change indicator, and GEN-07 metadata `{ actorId, action: reset_password,
targetType, targetId }`. They contain neither the temporary password nor the
target's existing hash/token/account document. The Task 8 audit enum accepts this
action; no password fields or arbitrary audit metadata were added. A plan is not
an executable reset request, an authorization token or proof of a completed reset.

`resetPassword` validates/prepares, then always throws ServiceUnavailableException.
No password is written, hashed, returned or logged; no successful audit event is
recorded. Existing registration/createUser/lockout methods are not reset
workarounds. `AdminPasswordResetResponseDto` is a future password-free success
model only and is never returned while persistence is blocked. No HTTP handler
is registered.

Remaining Member 1 dependencies and later Task 8 wiring:

1. A secure reset persistence interface and reusable management API that sets
   the new salted password hash and durable next-login-change requirement
   together, while preserving role, assignment and account status.
2. Next-login forced-change enforcement using the owner's password rules; do
   not implement login/token/session restrictions or hashing in Task 8.
3. Authentication/admin guards before exposing the PDF's POST route. Construct
   the target from the route and prevent body override. Keep credentials out of
   logging/error/Swagger examples and public responses.
4. Recheck target role/status during persistence, coordinate existing
   `AuditLogsService.record` with the reset and explicit failure recovery, and
   never emit success before the mandatory password-change state is guaranteed.
5. Test actual secure storage, subsequent forced password change, authorization,
   suspended-account behavior and real audit persistence in an approved isolated
   environment. No real persistence or login behavior has been verified here.

Offline ACC-07a tests run with the existing admin command. They cover owner
password rules, ID/role/status eligibility, invalid/extra input, safe plans/errors/
serialization/Swagger models, read failures and blocked persistence. The audit
suite also runs separately because its action enum was extended. All owner
interfaces/models are mocked; no credentials, shared database or reset system
outside Task 8 is accessed or implemented.

## ACC-17 administrative booking inspection

Official Mandatory ACC-17 requires a read-only list of all flight and hotel
bookings with reference, user, provider, dates, amount and status, filterable by
type, status and date range. Dependencies are FLT-23 and HTL-17. GEN-05 fixes
page size at 10. PDF section 8.2 lists `GET /api/admin/bookings`.

`BookingInspectionService.listBookings({ type?, status?, from?, to?, page? })`
validates input, constructs one normalized adapter request, and maps a safe
administrative page. No booking schema, lifecycle, creation, cancellation,
payment or refund implementation is added. No booking model is accessed directly.

### Read-adapter boundary

`BOOKING_INSPECTION_READER` is a Task 8 DI token for `BookingInspectionReader`.
Its `readPage` contract is a normalized read projection, not Member 4's schema
or a claim that an owner API already exists. The registered default
`UnavailableBookingInspectionReader` always throws ServiceUnavailableException.
Actual retrieval is therefore blocked, not reported as an empty successful page.

The later Task 8 adapter must consume Member 4's exported read interface(s) and
map their authoritative fields/statuses to the projection. It must apply all
filters, ordering, total count and pagination across flight and hotel bookings
**together**, before limiting a page. Do not concatenate two separately paginated
pages or fetch every booking into application memory. Global merge/count
capabilities must be agreed with Member 4 before implementation; no owner
interface, schema or module was changed here.

### Documented defaults to confirm during integration

ACC-17 does not specify a date field, overlap semantics or sort order. Task 8's
proposed contract uses inclusive travel-start dates (`from` / `to` as YYYY-MM-DD):
flight UTC departure date, hotel check-in calendar date. It does not filter by
booking creation time or interval overlap. Ordering is travel start descending,
then type and ID ascending. The adapter must normalize flight timestamps for
comparison and compare hotel check-in as midnight UTC solely for this ordering,
without rewriting hotel dates or stored owner data. Confirm these conventions
with Member 4 before activation.

`type` is flight/hotel; status transport labels follow GEN-11: Pending Payment,
Confirmed, Completed, Expired, Cancelled. These are filter/response labels, not a
new persistent booking enum or lifecycle. Omitted filters include all types and
statuses. Date bounds may be one-sided/equal; reversed/invalid dates are rejected.
Page defaults to 1, size is fixed at 10; unsupported filter/sort/pageSize keys are
rejected. No custom sorting feature was added.

### Response safety

Responses are `{ items, total, page, pageSize: 10, totalPages }`. Each item has
only ID, type, reference, user ID/display name, provider ID/display name, start/end
dates, amount value/currency and status. A not-yet-generated confirmation reference
is explicitly null, never fabricated. Flight dates are zoned instants; hotel dates
are calendar dates. Currency comes from authoritative owner/platform data; Task 8
does not convert money or retrieve payment credentials.

Both flat and nested response fields use explicit allowlists. Passenger names,
passport/ID numbers, emails, tokens, payment/card credentials, raw account/payment
objects and arbitrary owner fields are not copied. Malformed adapter projections
and oversized pages fail generically; source errors are redacted rather than
echoing potentially private details. Empty matches have zero total pages;
out-of-range pages are empty with the owner-provided total. Exact totals/snapshot
consistency and real ordering remain the owner's adapter integration concern.

### Missing dependencies and verification

- Member 4: booking read APIs, authoritative statuses/amounts/identifiers and
  dates, minimal user/provider projections and globally filtered/sorted/paged
  count/list support. Both local booking modules are empty scaffolds.
- Member 1: authentication/admin-role guards before exposing the PDF route. The
  service is internal only; `AdminController` still has no HTTP handlers.
- Task 8 later: wire the adapter, confirm date/sort/null-reference conventions,
  document the guarded route with the query/page DTOs, and run live role and
  real mixed-booking retrieval tests in an explicitly approved environment.

Offline tests exercise validation, generated filter/sort/global-page requests,
both response mappings, reference nullability, privacy, empty/out-of-range pages,
malformed projections, missing dependency behavior and Swagger generation with
zero exposed routes. They mock the reader; they do not prove actual MongoDB
filter execution, global database sorting/counts, timezone mapping or Member 4
adapter behavior. No shared database or environment credentials were accessed.

## GEN-10 administrative content moderation

Official Mandatory GEN-10 states:

> The system shall allow an admin to view the list of open reports and resolve
> each by dismissing it, hiding the content or deleting it, and to hide or delete
> any post, comment, review or itinerary directly. Hidden content is visible only
> to its author and admins.

GEN-09 owns report submission/persistence. GEN-05 fixes pages at 10; GEN-07
requires administrative audit logging. PDF sections 6.6/6.7 confirm moderation
and audit requirements; section 8.2 lists GET/PATCH admin report routes and direct
content deletion. The workbook also requires direct hiding without a report.

### Task 8 read boundary and plans

`MODERATION_READER` / `ModerationReader` is a Task 8 normalized **read-only**
contract with `listOpenReports`, `findReport` and `findContent`. It is not an
implementation of GEN-09 or a replacement for owner APIs. The default
`UnavailableModerationReader` always throws unavailable. No report/content
schema, write adapter, submission API or owner persistence was introduced.

`ContentModerationService` checks the active administrator through the existing
`UsersService.findById`. Actor IDs must come from Member 1's verified principal;
these checks do not authenticate arbitrary IDs or replace guards.

- `listReports(actorId, { contentType?, status?, page? })` lists **open reports
  only**, optionally filtered by post/comment/review/itinerary. Explicit status
  must be open; resolved/unknown status is rejected. Page size is 10, page defaults
  to 1; newest createdAt then ID descending is a documented local sort default.
  The owner adapter must filter/count/page before returning data, not fetch all
  reports into memory. Archived-report browsing is not implemented.
- List responses contain report ID, content type/ID, reason text, reporter ID,
  open status and creation time. No email, account credentials, raw content body
  or arbitrary owner objects are returned. Reasons are data, not HTML rendering
  instructions. Unknown inputs and malformed/mismatched owner projections fail.
- `prepareReportResolution(actorId, { reportId, decision })` supports dismiss,
  hide and delete, only for an open report. Its content target comes from the
  report owner snapshot, never a body-supplied replacement.
- Dismiss plans resolve the report but leave content unchanged; they never unhide
  content and can dismiss a stale report whose content no longer exists.
- Hide/delete plans require existing, matching owner content. Repeated hide,
  deleted content and already-resolved reports conflict; missing content/reports
  return not found. Deleting already-hidden content is allowed. These repeated-
  operation responses are local defaults to confirm with the owners.
- `prepareDirectAction(actorId, { contentType, contentId, decision })` permits
  hide/delete on any of the four supported types without looking up a report.
  Direct dismiss and body-supplied author/state overrides are rejected. Direct
  actions do not implicitly close every other report about the content.

Transport report states open/resolved and content states available/hidden/deleted
are normalized read labels, not new persisted schemas. Available means only
not administratively hidden/deleted; it does **not** imply published/public.
IDs are validated and compared as canonical ObjectIds. The owner must map their
actual statuses and content identifiers to this contract before activation.

### Visibility, audit and blocked persistence

Plans express content change plus a visibility restriction: unchanged for dismiss,
author-and-admins-only for hide, no content access for deletion. These are access
**ceilings**, not grants: no plan makes private itineraries, drafts or other
restricted content public. Author identity must come from the content owner.
Only owner content read/search/list APIs can enforce the restriction; Task 8
does not implement a parallel content authorization system or those endpoints.

Plans prepare existing GEN-07 metadata: dismiss targets the report; hide/delete
targets the affected content with its supported target type. No reason text,
body, author profile, token or raw request is placed in audit metadata.

`resolveReport` and `moderateContent` validate/prepare and then throw unavailable.
They never mutate content, close reports or record a successful audit event.
An absent adapter blocks all owner reads rather than fabricating success or empty
data. Source errors, including account reads, are redacted to static messages.
Swagger models are implemented/tested offline, but `AdminController` has no
report/content HTTP handlers and no live Swagger route is advertised.

### Integration dependencies

| Owner                               | Required interface/behavior                                                                                                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Member 1                            | Authentication/admin guards and verified actor context before route activation                                                                                                               |
| Member 6                            | Authoritative itinerary lookup, hide/delete operations and author/admin-only hidden visibility across private/public reads and searches                                                      |
| Member 7                            | Reports open-list/read/resolution interfaces plus post/comment/review lookup/hide/delete and corresponding hidden visibility enforcement                                                     |
| Task 8 after owner interfaces exist | Adapter mapping, expected-open/current-content concurrency checks, coordinated report/content mutation and GEN-07 recording, explicit transaction/recovery strategy and guarded route wiring |

Avoid partial resolution: a report must not be marked resolved before its chosen
content action succeeds. Recheck report/content state at mutation time; plans are
not authorization tokens or race protection. Coordinate successful audit recording
with actual mutation. Do not silently ignore failures, implement owner deletion
cascades or automatically resolve other reports without an agreed owner contract.

Remaining verification includes real report retrieval/filter/count ordering,
owner state mapping, persisted resolution and direct actions, concurrency/recovery,
actual hidden author/admin access versus guest/other users, unchanged private
visibility, deletion semantics, audit persistence and live guards/Swagger UI.
Offline tests cover request/adapter validation, decisions/states/types, pagination,
authorization assumptions, access-intent plans, missing dependencies and redacted
errors using mocks only. No shared database, owner writes or report APIs were used.
