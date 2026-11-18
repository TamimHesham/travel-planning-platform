# PR #10 integration status

The current merged routes retain Task 1's `/admin/accounts` aliases, chosen-password
POST reset, provider lifecycle and real Mongo booking inspection. Task 8 adds
owner-delegated account listing, transaction-local account eligibility checks,
password-safe reset responses, canonical/legacy audit filters and report listing.
Hotel and airline moderator creation both use UsersService provider validation.
Account status, in-app notification and audit writes share one transaction;
notification failure rolls the account change back. There is no separate receipt.
Booking inspection accepts persisted lowercase statuses and the original
`Confirmed`/`Cancelled`-style query spellings, returning lowercase statuses.
Responses include all airlines and ordered flight segments; `provider` remains a
first-provider compatibility alias. Pagination remains one global page of 10.
The Mongo reader uses model-only imports and does not run booking lifecycle jobs.

**Remaining Task 8 limitation:** report listing is connected, but report decisions
and direct content moderation remain explicitly unavailable (503). Their presence
in Swagger does not establish completion of GEN-10. This patch resolves integration
and preserves the tested Task 1 behavior; it does not claim all Task 8 work is done.

The sections below preserve the earlier planning history. Statements about blocked
bookings, hotel creation, provider status, or after-commit notifications are superseded
by this section and the implementation.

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

Dependency: ACC-04. Mandatory GEN-05 sets page size to 10. The project PDF
allows consistent RESTful endpoint naming variations, so the existing route stays.

## Canonical integrated flow

`GET /api/admin/users` -> `AdminService.listAccounts()` ->
`UsersService.findAllUsers(page, 10, search, role, status)`.

The Task 8 service no longer builds its own MongoDB query. Member 1's existing
query, schema, enums, projection and stable `{ createdAt: -1, _id: -1 }` ordering
are reused unchanged. The redundant User model registration in AdminModule was
removed. Other admin endpoints retain their existing service calls.

The existing `JwtAuthGuard`, `RolesGuard` and `@Roles(UserRole.ADMIN)` protect the
route. Active status, token version, inactivity and mandatory password-change
checks remain enforced. The canonical guard maintains session activity; ACC-14
itself performs no account mutations or audit writes.

- Query: `page` (default 1), `search`, `role`, `status`; existing `limit=10` is
  accepted. Other limit values are rejected with 400 to enforce GEN-05.
- Pages contain at most 10 accounts; final and empty pages can contain fewer.
  Pages must be positive integers with safely bounded offsets. Unknown query
  fields and repeated scalar parameters are rejected.
- Search preserves the existing HTTP behavior: a case-insensitive literal
  substring of first name, last name or email. Whitespace is trimmed and regex
  metacharacters are escaped by the owner query. Search has a 100-character bound.
  Combined full-name phrase matching from the old, unrouted Task 8 query is not
  supported by the owner interface; adding it requires Member 1 coordination.
- Role and status filters combine with search. All owner enum values are accepted,
  including legacy `moderator`, `hotel_moderator` and `airline_moderator`.
  There is no implicit exclusion of admins, suspended or deleted accounts.
- The HTTP envelope stays `{ data, pagination: { page, limit, total, totalPages } }`.
  Rows retain `id`, `firstName`, `lastName`, `email`, `role`, `status`,
  `assignedProviderId`, `createdAt`, `updatedAt`. Name is represented by first/last
  fields and registration date by `createdAt`. Assignment and update timestamps
  are retained for existing API compatibility. Missing assignment is null;
  missing legacy timestamps remain omitted in JSON, without fabricated dates.
- The owner query uses an inclusion projection. Task 8 additionally reconstructs
  an explicit response allowlist; no credential, token, login, phone, consent or
  arbitrary future fields are returned. Pagination metadata is allowlisted too.
- Count and data are separate owner reads with identical filters, not a snapshot
  transaction. Concurrent account changes may make count and data briefly differ.
- Swagger documents this actual route, cookie authentication, enum filters,
  fixed limit, response shape and 400/401/403 responses. No second listing route
  or `/admin/accounts` alias was added.

## Safe offline verification

From `backend`:

```text
node --experimental-vm-modules node_modules/jest/bin/jest.js --config src/admin/jest.config.cjs --runInBand --no-cache --runTestsByPath src/admin/admin.service.spec.ts src/admin/account-listing.http.spec.ts
node node_modules/typescript/bin/tsc --project src/admin/tsconfig.acc14.json
```

The HTTP suite imports the production AdminModule/controller and uses the real
Task 8 service, UsersService, JWT verification and authorization guards. Only
infrastructure modules are replaced with in-memory models and a test-only JWT key.
It never imports AppModule, loads environment files, connects to MongoDB, starts
booking workers, runs seeds or calls the production bootstrap. Supertest exercises
an isolated test HTTP server. Guard session activity writes are simulated in memory.
The query double implements filtering/pagination but does not verify MongoDB's
execution engine or real database indexes; those remain outside these checks.

The focused no-emit/no-incremental TypeScript config checks ACC-14 production/test
entry points and their dependencies without producing build artifacts.

## ACC-13 moderator creation: airline integrated, hotel assignment blocked

Official Mandatory ACC-13 states:

> The system shall allow an admin to create a hotel or airline moderator account
> (name, email, role) linked to exactly one hotel or airline, with a temporary
> password set by the admin. The moderator must change the password on first login.

Dependencies: ACC-04, FLT-01, HTL-01. The PDF lists POST /api/admin/moderators and
restricts each moderator to one assigned provider.

### Canonical contract and safe airline integration

POST `/api/admin/moderators` retains JwtAuthGuard, RolesGuard and ADMIN access.
It now invokes Task 8 ModeratorCreationService inside the existing account/audit
transaction. Member 1 alone owns the final duplicate-email check, random account
ID, bcrypt hashing, specialized role, active status, first-login flag and save.

There is one DTO: `CreateModeratorDto`, including the old pending DTO import as a
re-export. Its HTTP contract stays `firstName`, `lastName`, `email`, `role`,
`assignedProviderId`, `temporaryPassword`. Names/email are trimmed and email is
lowercase; the admin-set password is not trimmed. Existing owner password rules
apply (8-128 characters, a letter and a digit). Generic moderator/admin/traveler
roles, extra account/assignment fields, array selections and invalid IDs fail
validation. Exactly one scalar provider ID is allowed; the specialized role
selects the provider category. The old unrouted generic-role/password/providerType/
providerId payload is not another supported API.

The service rechecks an active administrator using role/status-only User model
reads in the same transaction. Airline creation uses Member 2's exported
`AirlinesService.findOne(assignedProviderId)`: only an ID present in the Airline
collection passes, so an ID belonging only to another provider type is rejected.
The selected ID is normalized from the returned owner document before delegation.
AdminModule imports AirlinesModule, without copying its lookup implementation.

The existing `UsersService.createModerator(dto, session)` creates the account once
and stores one assignedProviderId. The existing canonical JWT guard derives its
airline principal from that field; the owner's controller then restricts airline
operations to that provider. No direct User/provider assignment write or call to
the nontransactional assignment updater is added. The legacy separate airlineId
field is not independently synchronized by Task 8.

After persistence succeeds, the controller writes exactly one existing
MODERATOR_CREATED audit in that session. GEN-07 normalizes it to create/moderator
and accepts only the safe assignment ID/IP metadata. Duplicate prechecks and the
owner's unique-email index remain owner persistence behavior; a duplicate-index
race is mapped to a safe 409. Other unexpected failures return a generic 500,
without forwarding credential-bearing driver diagnostics.

### Password handoff and response

The administrator chooses and already knows the initial temporary password.
Creation does not echo it, send email, log it or store it in extra fields. The DTO
excludes it when serialized to plain output. The owner response remains
`{ message, moderator: { id, firstName, lastName, email, role, status,
assignedProviderId, mustChangePassword } }`. Swagger marks the input password
write-only and supplies no populated examples or password-bearing response model.
The canonical guard enforces first-login password change; owner password-change
logic is reused unchanged.

### Explicit hotel and owner boundaries

Hotel creation returns 503 before any account save or audit write. A string in
User.assignedProviderId does not grant hotel management: Member 3 authorizes via
Hotel.moderatorId. Its exported getHotel is an active/public details lookup; the
available updateHotel assignment path has no shared session/CAS contract and
writes provider ownership. Task 8 does not call it or create orphan moderators.
No hotel existence/assignment completeness is claimed for this blocked branch.

Members 1 and 3 must agree a transaction-compatible creation/assignment workflow,
including initial hotel setup and exactly-one-provider semantics. Task 8 will not
invent reciprocal writes or import raw hotel models as a substitute.

Member 2's exported airline lookup lacks a session parameter. Airline existence
is verified at lookup time, not locked atomically against concurrent external
provider deletion. Stronger provider lifecycle guarantees require Member 2's
owner interface. No new provider schema/status/deletion behavior is implemented.
The existing Member 1 alternate JwtCookieAuthGuard gap described under ACC-07a
also prevents claiming global forced-change enforcement beyond canonical guards.

API differences: hotel requests that formerly created only a User now return
503. Missing/wrong-type airline IDs return 404 instead of creating unverified
assignments. Duplicate races return 409; unexpected failures use safe generic
messages. Successful airline creation keeps the existing body and response shape.

### Offline verification

```text
node --experimental-vm-modules node_modules/jest/bin/jest.js --config src/admin/jest.config.cjs --runInBand --no-cache --runTestsByPath src/admin/moderator-creation.service.spec.ts src/admin/moderator-creation.http.spec.ts
node node_modules/typescript/bin/tsc --project src/admin/tsconfig.acc13.json
```

ACC-13: 91 tests passed. Previous ACC-14/ACC-16/ACC-07a suites: 248 passed.
GEN-07 regression: 114 passed. Focused ACC-13 TypeScript passed; full repository
checking still reports the same 13 unrelated dependency/airline/hotel test errors.

Tests use the real Task 8/owner creation, airline lookup, guards, hashing,
change-password and airline authorization controllers with offline models and
transaction snapshots. They cover duplicate email/races, invalid provider IDs,
provider category validation, password rules, hotel blocking, audit failures and
simulated rollback. Existing regression HTTP fixtures replace the newly imported
AirlinesModule with offline lookups; GEN-07's success fixture now uses the supported
airline role, while ACC-13 verifies the blocked hotel branch explicitly.
No configuration secrets, database, seed, migration or production bootstrap is
used. Real MongoDB transactions/indexes and deployed provider lifecycle behavior
remain separately authorized live-verification needs.

## ACC-16 registered-user suspension/reactivation

Mandatory workbook ACC-16 states:

> The system shall allow an admin to suspend and reactivate registered users
> (for example, for abusive content). Suspended users cannot log in, their existing
> bookings remain valid, and their content stays visible unless hidden through
> GEN-10.

Dependency: ACC-14. No mandatory reason, timestamp or notification is specified
by ACC-16. The PDF lists shared account-status routes and allows RESTful naming
variations, so existing `/api/admin/users/:id/suspend` and `/reactivate` stay.

### Integrated flow and role boundary

Both PATCH routes retain Member 1's JwtAuthGuard, RolesGuard and ADMIN role check.
The path DTO rejects invalid ObjectIds before opening a session. Actor identity
comes from the authenticated principal, action from the route, and target from
the path. Existing request bodies remain ignored; they cannot select actor,
target, next status or audit fields.

Within the existing `withTransaction` callback, Task 8 reads the target role using
the registered User model and the same session. For a `traveler` target, the route
calls RegisteredUserStatusService. Its former read-only policy now validates the
active administrator and traveler role/status using projected reads in that same
transaction, then delegates to Member 1's existing `suspendUser(targetId, session)`
or `reactivateUser(targetId, session)`. It does not update User documents itself.

The service still offers `prepareUserStatusChange` for read-only previews. A plan
alone never writes and is not an authorization/concurrency token. Execution
revalidates current state and requires an active caller-owned transaction session.
Optional connection injection supports offline preview-only modules; transactional
execution fails closed if a transactional account reader is unavailable.

Generic, hotel and airline moderator targets now use the integrated ACC-15 policy,
existing owner persistence and GEN-07 moderator classification, with notifications
after commit as documented below. Provider status stays separate. Administrator and unknown-role
targets are forbidden, including suspended administrators on reactivation.

### State, audit and preserved data

- Traveler suspension requires active -> suspended; reactivation requires
  suspended -> active. Deleted, repeated or otherwise ineligible traveler states
  return 409. Missing targets return 404; invalid IDs return 400; role violations
  return 403. Moderator repeated/deleted transitions also return 409 under ACC-15.
- Member 1 owns conditional persistence, token-version increments, refresh/reset
  credential revocation, lockout handling and login restrictions. None of these
  implementations, enums or schemas was copied or modified. Owner conditional
  update failures still propagate as 400; Task 8 does not invent successful state.
- After owner persistence succeeds, the controller inserts exactly one existing
  `USER_SUSPENDED`/`USER_REACTIVATED` audit via `create(..., session)`. GEN-07 stores
  canonical suspend/reactivate actions and accurate user/moderator target types.
  Audit errors propagate through the same transaction; session cleanup remains
  in `finally`. Failed/rejected transitions generate no success audit.
- Success preserves `{ message, userId, status }` from the owner service.
  Swagger documents this response, cookie authentication, eligibility and errors.
- ACC-16 does not access/change bookings, content or providers; moderator
  notifications are handled separately by ACC-15.
  Suspension does not mean booking cancellation or content hiding. Existing
  confirmed booking records and visibility are not deliberately changed.

Public API changes: repeated/deleted traveler transitions now return 409 instead
of the former generic owner 400. Administrator/unknown-role targets now return
403, including administrator reactivation previously allowed by the generic
owner method. Invalid IDs now fail before opening a transaction. Moderator
handling, route names and successful response fields remain unchanged.

### Offline verification and limits

```text
node --experimental-vm-modules node_modules/jest/bin/jest.js --config src/admin/jest.config.cjs --runInBand --no-cache --runTestsByPath src/admin/registered-user-status.service.spec.ts src/admin/registered-user-status.http.spec.ts
node node_modules/typescript/bin/tsc --project src/admin/tsconfig.acc16.json
```

ACC-16: 88 tests passed. ACC-14 regression: 76 passed. GEN-07 regression: 114 passed.
Tests use the real production AdminModule, controller, traveler service, owner
UsersService and audit service with in-memory model/transaction substitutes and
real guards/JWT verification. Member 1's AuthService is also exercised offline:
suspended login is rejected, old sessions fail after reactivation, and fresh
login succeeds. Fixtures/model-name assertions check that status operations do
not access booking/content models; immutable sentinels remain unchanged.

Offline rollback snapshots verify orchestration and shared-session arguments,
not MongoDB's real transaction engine. Shared-database state, transaction retry
behavior, actual booking/content visibility and production query wiring still
need separately authorized live verification. No shared database, environment
files, seeds, migrations or production application bootstrap were accessed.
Repository-wide TypeScript still reports missing stripe/nodemailer packages and
existing airline/hotel test typing errors; other members' files were not changed.

## ACC-15 moderator and provider status operations

Official Mandatory ACC-15 requires an admin to suspend/reactivate moderator
accounts and, separately, deactivate/reactivate hotels or airlines. Suspended
moderators cannot log in. Deactivated providers must be hidden from search and
unbookable, while existing Confirmed bookings remain valid. Affected parties
receive an in-app notification. Dependencies: ACC-13 and GEN-01. The project PDF
section 8.2 reinforces account/provider separation.

### Integrated moderator workflow

The existing guarded PATCH /api/admin/users/:id/suspend and /reactivate routes
now delegate moderator targets to ModeratorProviderStatusService. Both specialized
roles (airline_moderator, hotel_moderator) and legacy moderator are supported.
Traveler targets continue through ACC-16. No third route or persistence path exists.

The service validates the principal/target IDs, checks the active administrator
and target role/status inside the caller's transaction using projected User reads,
then delegates to unchanged UsersService.suspendUser / reactivateUser with that
same session. Repeated or deleted moderator transitions return 409. Invalid IDs
return 400, missing accounts 404 and ineligible roles 403. Owner conditional-update
failure still returns 400. Member 1 owns token revocation and suspended login
restrictions; Task 8 neither reimplements them nor writes account fields itself.

The controller inserts exactly one audit with the same session: canonical
suspend/reactivate action, moderator target, actor/target IDs and server timestamp.
Audit failure aborts account mutation; no notification is attempted before commit.
Offline rollback doubles verify orchestration, not real MongoDB transaction isolation.

### Notification boundary

After successful commit and session cleanup, Task 8 calls the real exported
NotificationsService.create without a session. Suspension uses ACCOUNT_SUSPENSION;
reactivation uses GENERAL. Only fixed text and accountId/action/status metadata
are passed. No credentials or raw errors enter notifications or responses.
The moderator success response adds notification:
{ status: 'created' | 'failed' | 'unavailable', transactional: false }.
Created means an in-app record was persisted, not read or delivered to a device.
Failure leaves the committed account and audit intact and returns 200 with failed;
there is no queued retry or exactly-once delivery claim. Suspended recipients cannot
read notifications through the active-account guard until reactivated.
Member 5 must supply an idempotent session-aware write or durable outbox/retry
contract to guarantee the mandatory notification effect across failures/crashes.
No Task 8 log or retry store is introduced.

### Provider operations remain blocked

deactivateProvider / reactivateProvider still validate IDs/types/admin then return
503 without provider writes, success audits or notifications. No provider HTTP
mutation route is exposed. planProviderStatusTransition is pure planning only:
trusted persisted activity input, transition validation, search/booking gate intent,
and preservation of Confirmed bookings. It performs no persistence or enforcement.

- Member 2: Airline has no persisted lifecycle field or exported session-aware
  admin lifecycle/CAS API. AirlinesService.findOne alone cannot implement this.
  Flight search/booking eligibility must be enforced by its owners.
- Member 3: Hotel.isActive exists, but getHotel/getHotelForActor exclude inactive
  hotels and updateHotel lacks a compatible lifecycle/session contract.
  An inactive-inclusive administrator lookup and atomic lifecycle API are needed.
  Task 8 will not bypass those restrictions or write Hotel directly.
- Member 4 with Members 2/3: define new booking/hold/confirmation race handling
  against provider lifecycle while leaving existing Confirmed bookings valid.
- Member 5: provider affected-recipient resolution and reliable notification
  contract; account notification creation already exists but has no session,
  idempotency or durable retry interface.

Moderator changes never alter provider activity or booking/content records.
Provider lifecycle acceptance criteria remain incomplete pending owner interfaces.
API coordination: moderator repeated/deleted state errors change from 400 to 409;
successful moderator responses gain the notification receipt. Traveler envelopes,
authentication guards and owner conditional-update failures are unchanged.

Offline validation: ACC-15 unit and actual guarded HTTP tests use real UsersService,
AuthService, audit service and NotificationsService with in-memory persistence.
Coverage includes role separation, guards, invalid/repeated/deleted targets,
session delegation, audit rollback, post-commit notification failure, safe metadata,
provider policy and blocked provider execution. No database/application startup,
seeds or owner schema changes are involved. Live transaction, search/booking
gating and notification durability verification still require coordinated testing.

## ACC-07a administrator-assisted password reset

Official Mandatory ACC-07a states:

> The system shall allow an admin to reset a user's or moderator's password to a
> temporary password. The account must set a new password that meets the password
> rules at its next login.

Dependencies: ACC-04 and ACC-14. ACC-01 requires at least eight characters,
including a letter and a digit. Member 1's change-password DTO supplies these
rules; Task 8 does not duplicate hashing, password generation or authentication.

### Actual guarded flow

The existing PATCH `/api/admin/users/:id/reset-password` remains behind the
canonical JwtAuthGuard, RolesGuard and ADMIN requirement. It accepts no password
body: Member 1 already generates a random temporary password. Task 8 now uses a
target-only DTO instead of its old password-input planner DTO. Existing bodies
remain ignored, so actor/target/status/password overrides have no effect.

The path ID is validated before a transaction opens. Within the existing
`withTransaction`, AdminPasswordResetService checks the active administrator and
eligible account role/status through role/status-only reads using the same
session. Active or suspended traveler, generic moderator, airline moderator and
hotel moderator accounts are eligible. Administrator/self, unknown-role and
deleted/unsupported-state targets are rejected. Preview preparation remains
read-only; execution requires an active caller transaction.

Actual persistence delegates once to the unchanged
`UsersService.adminResetPassword(targetId, session)`. Member 1 owns random password
generation, bcrypt hashing, token-version increments, credential revocation,
lockout reset and `mustChangePassword`. The account's existing suspension status
is preserved. Task 8 neither registers a replacement account nor sends email.

After persistence succeeds, the controller records one existing
`USER_PASSWORD_RESET` audit with the same session. GEN-07 canonical action is
`reset_password`; traveler targets are `user`, all moderator roles are `moderator`.
No password, hash, token, request body or arbitrary metadata enters that audit.
Failures abort the transaction and session cleanup remains in `finally`.

### Confidential handoff and error handling

Success preserves `{ message, userId, temporaryPassword, mustChangePassword }`.
The owner-generated temporary password is returned only to the authenticated
administrator after transaction success, with `Cache-Control: no-store` and
`Pragma: no-cache`. It is not stored in any additional field or copied to audit
plans. Swagger describes this intentional sensitive response with no populated
password examples. No temporary-password request schema or email workflow was added.

Unexpected password-reset/audit transaction exceptions are replaced with a generic
500 response without attaching the original error or cause. Database diagnostic
messages may contain hashes, so forwarding or logging those raw exceptions is
not permitted at this boundary. Known client validation/eligibility exceptions
remain safe. Task 8 introduces no password/request/response logging. Any external
proxy or future logging middleware must also avoid capturing this confidential
handoff; response headers do not implement log redaction outside this code.

Public API differences: route, success fields, generated-password handoff and
ignored-body behavior stay the same. Invalid IDs now fail before session creation.
Administrator/unknown-role targets return 403; deleted/unsupported-state targets
return 409, replacing the generic owner's earlier 400 or permissive behavior.
Unexpected transaction errors now have a generic password-safe message.

### Forced change and offline verification

Member 1's login still rejects suspended accounts. For active accounts, login with
the generated temporary password sets up the existing restricted session. The
canonical guard requires a password change, and the existing guarded
`PATCH /api/users/change-password` permits that operation. Its DTO validates new
password rules; UsersService verifies the temporary current password, clears the
forced-change flag, revokes sessions again, and requires a fresh login.

```text
node --experimental-vm-modules node_modules/jest/bin/jest.js --config src/admin/jest.config.cjs --runInBand --no-cache --runTestsByPath src/admin/admin-password-reset.service.spec.ts src/admin/admin-password-reset.http.spec.ts
node node_modules/typescript/bin/tsc --project src/admin/tsconfig.acc07a.json
```

Tests use production AdminController, Task 8 reset policy, UsersService, audit
service, UsersController/change-password and real guards/JWT/bcrypt, with in-memory
models and transaction snapshots. They cover eligible roles/states, protected
handoff, old access/refresh credential rejection, forced change, password rules,
repeat resets, unsafe body overrides, conditional-update failure, owner/audit
failure rollback and diagnostic/response/log sanitization. They do not load
AppModule, configuration/environment files, a database or background workers.

Real MongoDB commit/rollback/retry behavior and the deployed administrator handoff
remain separately authorized live-verification needs. Canonical guard enforcement
is tested. A concrete owner blocker remains: flight/hotel booking controllers
use Member 1's `JwtCookieAuthGuard`, which verifies JWT validity and active status
but does not check `tokenVersion` or `mustChangePassword`. Therefore an active
account can still use an unexpired old JWT, or a temporary-password session,
on those routes. Full-platform revocation and forced-change enforcement require
Member 1/booking-owner coordination. Task 8 implementation stopped at this
boundary; neither the alternate guard nor booking controllers was changed.

## ACC-17 administrative booking inspection

Official Mandatory ACC-17 (Final_ SP1_Reviewed_Requirements.xlsx) states:

> The system shall allow an admin to view a read-only list of all flight and hotel
> bookings (reference, user, provider, dates, amount, status), filterable by type,
> status and date range.

Dependencies: FLT-23 and HTL-17. GEN-05 fixes pages at 10. ACC-11 permits admin
access to all bookings while retaining owner/provider restrictions for other roles.

### Actual HTTP behavior: blocked retrieval

GET /api/admin/bookings retains Member 1's real JWT/admin guards. A valid request
now returns 503 with an explicit missing Member 4 dependency, replacing the
placeholder 200 with data: []. It never claims an empty result. Invalid queries
return 400; missing/revoked/inactive authentication returns 401; non-admin and
forced-change sessions return 403. Guard last-activity maintenance remains unchanged;
there are no booking status refreshes, booking writes, audit writes or notifications.

The endpoint shares independent query validation with BookingInspectionService,
but does not call it or a mock adapter. AdminModule still binds
BOOKING_INSPECTION_READER to UnavailableBookingInspectionReader. No booking module
or booking model is imported/registered by Task 8. No production success response
is advertised in Swagger until a real owner API supports all required behavior.

### Inspected Member 4 interfaces

- src/flight-bookings/flight-bookings.module.ts exports FlightBookingsService.
  listMine(userId: string, page = 1) and getMine(userId: string, bookingId: string)
  call refreshUserBookings, which updates expired holds and invokes global
  completeArrivedBookings. They are not read-only.
- src/hotel-bookings/hotel-bookings.module.ts exports HotelBookingsService.
  listMine/getMine likewise refresh expired holds and invoke completeDepartedStays.
  canReview also refreshes status. None may be used for ACC-17.
- FlightBookingsService.listForFlight(flightId: string, page = 1) is flight-scoped,
  limits statuses to confirmed/cancelled and omits required account/amount/global
  filter fields. HotelBookingsService.listForHotel(hotelId: string, page = 1) is
  hotel-scoped. Neither supplies global flight+hotel filters/order/count.
- Both booking services have onModuleInit lifecycle workers; importing them just
  to reach unsuitable reads would also activate those workers on app startup.
- FlightBooking contains ordered segments (currently one or two), each with its
  own airlineId, departureAtUtc and arrivalAtUtc; top-level flightId is outbound.
  HotelBooking uses hotelId, checkIn/checkOut and optional hotelName.
  Both contain bookingReference, totalPrice, currency and lowercase persisted
  statuses; neither offers the required exported global read contract.

### Exact proposed owner read contract (NOT an existing API)

Member 4 must export a side-effect-free global operation from an owner module,
with this logical signature (method naming remains theirs):

readAdministrativeBookingPage(
  request: BookingInspectionReadRequest
): Promise<{ items: readonly BookingInspectionRecord[]; total: number }>

Types are defined in booking-inspection.reader.ts as a Task 8 proposal, not an
owner implementation. An equivalent owner-owned projection is acceptable through
a future Task 8 adapter. Required semantics:

1. No lifecycle refresh, expiry/completion sweep, writes, refunds or worker startup
   on this read path. Return authoritative persisted statuses without transitions.
2. Optional type flight/hotel and status pending_payment/confirmed/completed/
   expired/cancelled; omitted filters include all. Unknown statuses fail safely.
3. Optional inclusive from/to travel-start dates (YYYY-MM-DD). Proposed convention:
   flight first/outbound segment departure in UTC; hotel check-in calendar date.
   Round-trip end is final segment arrival. This is not booking creation date or
   interval-overlap filtering. Member 4 and leader must approve these conventions.
4. One globally filtered page across both types, offset=(page-1)*10, limit=10,
   ordered by normalized travel start descending, then type and ID ascending.
   Hotel dates compare as UTC midnight only for sorting. Total counts ALL matching
   bookings before pagination; count/page must use compatible consistency semantics.
   Do not concatenate separately paged lists or load all bookings into Task 8 memory.
5. Minimal authoritative user/provider display projections, totalPrice and currency,
   reference (nullable only if owner explicitly has not issued one), and dates.
   Handle historical missing user/provider names through an agreed safe owner
   projection, not guessed identity or extra private data.
6. Flight projections retain each ordered segment's flightId, airline/providerId
   and zoned departure/arrival. Return distinct provider IDs/display names across
   segments, including different airlines on a return journey. Hotel has one provider.
7. No passenger names, identity/passport data, email, paymentId/credentials, raw
   account records, reset/session tokens or arbitrary metadata in the projection.

If exported through an existing worker-bearing booking module, Member 4 must also
provide a safe consumption arrangement that does not activate unintended lifecycle
workers. Task 8 will not modify owner lifecycle/module registration itself.

### Independent Task 8 validation and mapping

The service's proposed response is {items,total,page,pageSize:10,totalPages}.
Each item allowlists id/type/reference, user ID/display name, providers[], dates,
amount value/currency and lowercase status. Flight items additionally include
ordered segments[] with flightId, provider ID/name and dates; hotels omit segments.
A single provider field is deliberately not used for multi-airline journeys.
This replaces the older planning-only single-provider/title-case DTO contract;
it is not a newly functional public booking response.

Both request and projection use the actual lowercase owner status values.
Dates must be valid calendar dates (hotel) or zoned instants (flight). Mapping
rejects negative/non-finite amounts, invalid currency, reversed dates, missing or
duplicate providers, missing/unrecognized segment providers, overlapping/out-of-order
segments and inconsistent first-departure/final-arrival bounds. Current flight
schema supports one/two segments. Nested values are rebuilt from allowlists.
Source errors are redacted; malformed projections fail generically with 502.
These tests cannot prove an owner query applies filters, ordering or count correctly.

### Verification and activation boundary

Offline unit tests use a clearly labelled mock reader for contract/mapping checks.
Guarded HTTP tests use the real AdminModule/controller/JWT and role guards with
offline infrastructure; they keep the real unavailable reader binding and assert
that neither the reader nor inspection service is invoked. They verify 503 rather
than a simulated 200 and forbid booking model/connection/audit/notification access.
Authentication activity writes are simulated offline as required by the owner guard.

ACC-17 retrieval remains incomplete. After Member 4 supplies the contract and
date/order/response conventions are agreed, Task 8 can implement the thin adapter,
wire the canonical route/service, update success Swagger and run approved live
mixed-type pagination/count, timezone, privacy and read-side-effect verification.
No owner files, shared database, credentials, seeds or booking workers were touched.

## GEN-10 administrative content moderation

Official Mandatory GEN-10 states:

> The system shall allow an admin to view the list of open reports and resolve
> each by dismissing it, hiding the content or deleting it, and to hide or delete
> any post, comment, review or itinerary directly. Hidden content is visible only
> to its author and admins.

Dependency: GEN-09. GEN-05 requires pages of 10. Project PDF sections 6.6/6.7
also require administrative report review, dismissal/hiding/deletion and auditability.

### Integrated read-only report flow

GET /api/admin/reports -> ContentModerationService.listReports ->
OwnerModerationReader -> Member 7 ReportsService.findAll(QueryReportsDto).

AdminModule imports the existing exported BlogModule; Task 8 registers no owner
models and does not query reports/posts/comments directly. The real JwtAuthGuard,
RolesGuard and admin role protect every new moderation route. Service checks use
the verified administrator's ID and the unchanged UsersService.findById.
Guard activity maintenance remains unchanged; report listing performs no writes.

Owner signatures in src/blog/reports.service.ts:
- findAll(query: QueryReportsDto): read-only {data,meta:{total,page,limit,totalPages}}.
  Supports owner status, targetType, page and limit. Populates reporter display fields.
- findOne(id: string): read-only report document, throws 404 when missing.
- resolve(id: string, adminId: string, action: ReportAction): WRITES without a
  session or expected-state atomic update contract; deliberately never invoked.

The adapter requests status pending, limit 10 and the requested page; canonical
contentType post/comment maps to owner targetType. It maps pending -> open and
dismissed/hidden/deleted -> resolved for internal report lookup. IDs/timestamps
are normalized; populated users are reduced to reporterId only, or null if the
populated account has been deleted. It never spreads/serializes owner documents.

Responses are {items,total,page,pageSize:10,totalPages}. Each item contains only
id, contentType, contentId, reason (maximum 500 characters), reporterId, status
and createdAt. No content bodies, image/media fields, profiles, credentials,
resolvedBy or arbitrary owner fields are returned. Reason text is untrusted data,
not HTML. Empty/out-of-range pages use real owner counts; owner errors and malformed
projections produce generic 502 responses, without private source messages.

Query: contentType?, status=open?, page? (positive bounded integer, default 1).
Unsupported keys/page sizes and unknown/resolved/pending transport statuses return
400. Review/itinerary filters return explicit 503, not a fabricated empty page:
Member 7's report schema supports only post/comment. Omitting contentType lists
all currently supported owner reports.

Ordering limitation: the real owner sorts createdAt descending only, without an
ID tie-break. Task 8 preserves that actual ordering, not a fictitious stable sort.
Equal timestamps can reorder across pages. Count and data are separate reads,
not a guaranteed snapshot under concurrent changes. Member 7 must add deterministic
secondary ordering and agree count/list consistency; Task 8 does not fetch all
reports or repaginate/reorder a limited page to pretend to fix either issue.

### Explicitly blocked HTTP mutations

PATCH /api/admin/reports/:reportId/resolve with {decision:dismiss|hide|delete}.
For existing open reports, valid decisions return 503 without owner mutation or
audit success. Missing reports return 404, already-resolved reports 409, invalid
IDs/actions/extra body fields 400 and owner read failure 502. Dismissal can use a
read-only plan even if content was deleted, but is not persisted.

PATCH /api/admin/content/:contentType/:contentId with {decision:hide|delete}.
All four types (post/comment/review/itinerary) currently return 503 after validation
and authorization, before content access or writes. Unknown types, bad IDs,
dismiss/unknown decisions and extra input fields return 400. No owner identity
is impersonated and no visibility/ownership check is bypassed.

Both routes retain canonical 401/403 enforcement and advertise unavailable behavior
in Swagger, with no misleading 200 success model. No prior public route was replaced.
The existing planning DTO/result models remain plans, not proof of functionality.

### Why mutations and full visibility remain blocked

| Owner | Actual interfaces and missing behavior |
| --- | --- |
| Member 7 | ReportsService.resolve, BlogService.adminHidePost/adminDeletePost and CommentsService.adminHide/adminDelete exist, but take no ClientSession and lack atomic expected-state/CAS operations. Post deletion also cascades comments/likes/report states/tags and deletes files; comment deletion updates counts separately. |
| Member 7 | No exported minimal administrator content snapshot API. BlogService.getPost(id,userId?) permits a nonpublic post only for its author, without an admin-role exception; passing an author ID to bypass that restriction is forbidden. CommentsService has no admin snapshot read. |
| Member 3 | HotelsService is exported and getHotelReviews reads reviews for an active hotel. HotelReview has no administrative hidden state and no exported moderation hide/delete contract. Task 8 does not invent one or reuse provider updates. |
| Member 6 | ItinerariesService is not exported (only ExchangeRateService is). findOne/remove enforce ownership, public reads filter isPublic, and there is no administrative hidden-state/read/hide/delete contract. Task 8 does not change isPublic to simulate moderation. |

Observed visibility/security gaps requiring owner coordination:
- Public blog queries filter published and isHidden=false. getPost allows only
  the author for hidden/draft records; there is no administrator exception.
  Its public HTTP handler does not run an optional JWT guard, so author context
  cannot be assumed from a cookie alone.
- CommentsService.listForPost excludes hidden comments and requires a nonhidden
  published parent. It provides no hidden-comment author/admin read exception.
- GET /api/media/blog/:filename serves files by filename without authentication
  or a parent-content visibility check. Hiding a post does not revoke its media URL.
- BlogAuthGuard itself checks only pre-existing request.user identity; it does
  not validate a JWT or populate user context. Member 1/7 must coordinate this
  bridge separately; new Task 8 routes use the canonical JWT guard directly.
- Review/itinerary public/owner/admin/media behavior cannot enforce administrative
  hidden content without their owners' moderation contracts.

No complete hidden-content enforcement is claimed. No raw hidden content or media
is accessed by the report list. Full public, author, administrator, search/list,
clone/comment/interaction and media enforcement must be verified by owners.

### Audit behavior and exact dependency boundary

Existing account mutation + GEN-07 transactions are untouched. Report listing
writes no audit event. resolveReport/moderateContent still stop with 503 and write
no success audit. prepareReportResolution/prepareDirectAction generate planning
metadata only: dismiss targets report; hide/delete targets content with the correct
type. They contain IDs/action only, no reason/content/profile/credential values.
A plan is neither an authorization token nor a concurrency guarantee.

To enable mutations, Members 7/3/6 must supply administrator-authorized minimal
content reads (including permitted hidden/deleted state) and session-aware
report/content operations. Report resolution must atomically check pending state,
apply the chosen content change, resolve the report with actor/timestamp and
coordinate exactly one GEN-07 record in the SAME transaction. Concurrent/repeated
transitions need owner CAS/conflict behavior. Direct actions require the equivalent
content-state check + audit contract without inventing report resolution.
Member 7 must define which other reports a deletion closes, how cascades/counts/tags
join the transaction and how filesystem deletion is safely deferred/recovered after
commit. Task 8 will not wrap a non-session owner write and falsely claim atomicity.
Owner exceptions/audit failures must not leave partial report/content success.

### Offline verification and remaining live checks

Unit tests distinguish pure mock-based planning tests from real ReportsService
findAll/findOne executions with offline model substitutes. Guarded HTTP tests use
the production AdminModule, controller, adapter, service, canonical guards and
real ReportsService. They test pending/open mapping, filters/pages/counts, safe
projection/deleted reporters, unsupported types, owner failures, invalid decisions,
authorization and blocked mutations. Throwing transaction/audit doubles must never
be invoked on blocked operations; no rollback support is falsely tested/claimed.

Visibility regression checks call real BlogService/CommentsService reads with
offline data and document current admin/media gaps without opening media files.
Prior account/audit/reference/booking-inspection suites remain offline. No shared
database, owner schema/service/guard edits, migrations, seeds or application startup.
GEN-10 is partially integrated: report listing works at code level; all moderation
writes and complete hidden-content enforcement remain blocked. Approved live testing
of owner query/count/populate behavior, MongoDB consistency, roles and eventual
atomic moderation/audit/media handling remains necessary.
