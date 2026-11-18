# GEN-07 Administrative audit logging

Mandatory workbook GEN-07: "The system shall keep an audit log of admin actions
(suspensions, deletions)." Dependencies: ACC-15, ACC-16, GEN-10. GEN-05 fixes list
page size at 10. The project PDF lists GET /api/admin/audit-logs.

## Consolidated internal writes

`create(data, session?)` remains available to the integrated account controller.
It normalizes legacy action names and delegates to the same private insertion
path as `record(input, session?)`. Both methods accept a caller-owned transaction
session, use Mongoose's array create form with `{ session }`, and propagate errors.
The service never creates an independent transaction or swallows an audit error.
Timestamp generation remains the existing immutable schema default `Date.now`.
No schema change, migration, seed or historical-record rewrite was performed.

Canonical actions are the existing AuditAction enum. The compatibility writer
retains known legacy action names and actor/target aliases for old readers.
Record callers use canonical action/target types. The compatibility writer now
also accepts an explicit targetType without changing existing call signatures.

Only backend-authenticated actor IDs may be supplied by mutation callers; there
is no public audit-writing endpoint. Internal services are not authentication
boundaries. Metadata permits only a valid assignedProviderId and valid source IP.
Canonical input rejects arbitrary/nested credential properties; the compatibility
writer discards unknown metadata. Metadata is sanitized again on reads, including
historical records. The database projection retrieves only allowed fields and
`details.assignedProviderId`, not arbitrary historical details. Responses are
reconstructed without spreading stored objects. Malformed historical identity,
action, target-type or timestamp values are returned as null, not arbitrary text.
There are no audit update/delete APIs; schema immutability is application-level
protection, not protection against direct privileged database access.

## Actual integrated mutation coverage

The production AdminController retains its existing guards, owner mutations,
`withTransaction` calls and session-finally cleanup. Within that same transaction:

| Existing operation | Canonical action | Target |
| --- | --- | --- |
| Suspend account | suspend | user or moderator |
| Reactivate account | reactivate | user or moderator |
| Create moderator | create | moderator |
| Admin password reset | reset_password | user or moderator |

For status changes and password resets, Task 8 reads only the role from Member 1's
registered User model using the same transaction session. Generic, hotel and
airline moderator roles all map to `moderator`. This does not modify account
schemas, role definitions, mutation logic or Member 1's return contracts.
Moderator creation already supplies an explicit moderator target. Only a safe
assignment ID is logged; neither its request password nor the generated reset
password is included. Failed/rejected mutations and GET listings do not generate
success audit events. An audit insertion error propagates through the owner's
existing transaction and prevents a success response.

## Guarded listing and historical compatibility

The existing GET /api/admin/audit-logs stays in AdminController behind the real
JwtAuthGuard, RolesGuard and ADMIN role requirement. No duplicate audit endpoint
is introduced in AuditLogsController. Swagger documents the actual response,
canonical filters, cookie authentication and 400/401/403 outcomes.

`list({ actorId?, targetId?, action?, targetType?, from?, to?, page?, limit? })`
uses one query implementation, fixed pages of 10, and `{ createdAt: -1, _id: -1 }`
ordering. Date bounds are inclusive valid ISO timestamps with explicit timezones.
Unknown fields, repeated scalar query values, invalid IDs/enums/date ranges and
unsafe page offsets are rejected. `limit=10` remains accepted; other sizes now
return 400. Count/data use identical filters but remain separate reads, not a
transactional snapshot.

`findAll(page, limit, filters?)` delegates to that same list/sanitizer and preserves
the existing HTTP `{ data, pagination }` envelope and known legacy `action` names.
It adds `canonicalAction` for consistent normalized consumers and fills canonical
actorId/targetId/targetType fields for known historical records. `record` and
`list` use canonical action values. Safe aliases remain in the HTTP response.

Actor/target/action/type filters include known historical alias-only records.
Canonical identity/type fields take precedence over contradictory legacy aliases.
A legacy MODERATOR_CREATED event without a target type maps to moderator; other
legacy account events keep their historical user classification. Their original
target role cannot be reconstructed reliably and is not guessed from today's
account. No migration or database repair is implied. Unknown historical actions
are retained as rows with null canonical values; unknown action strings are not
exposed. Arbitrary historical metadata is never forwarded.

## Remaining ownership boundary

This change covers the existing Task 8 AdminController mutations above. It does
not claim platform-wide audit completeness. Existing airline creation/moderator
assignment and hotel administrative writes are in Members 1-3 code and do not
currently call this service. Their write interfaces lack the shared transaction
contract needed for atomic domain/audit persistence. Owner cooperation is required;
after-the-fact audit inserts or global interceptors would not guarantee atomicity.
Those routes were inspected but not changed.

Task 8 provider lifecycle and content/report moderation services still prepare
plans or throw unavailable errors. They do not persist domain changes or audits.
Deletion, hide/dismiss and provider lifecycle actions remain dependencies of their
separately approved integrations; the ability to represent those audit actions
is not evidence those workflows are operational.

## Safe offline verification

From backend:

```text
node --experimental-vm-modules node_modules/jest/bin/jest.js --config src/audit-logs/jest.config.cjs --runInBand --no-cache
node node_modules/typescript/bin/tsc --project src/audit-logs/tsconfig.gen07.json
```

The guarded HTTP tests import the production AdminModule, AuditLogsModule,
controller, audit service, UsersService and guards. Infrastructure substitutes
provide in-memory user/audit models, test JWT configuration and transaction
snapshots. They verify filtering, response allowlists, shared-session arguments,
role classification, failure propagation, simulated rollback and session cleanup.
They do not prove MongoDB transaction/index behavior. No AppModule, environment
file, database connection, seed or background booking worker is started.

GEN-07: 114 tests passed. ACC-14 regression suites: 76 tests passed.
Focused GEN-07 and ACC-14 TypeScript checks passed without emitted artifacts.
Repository-wide production checking remains blocked by four missing-module errors
for stripe/nodemailer; full checking additionally reports nine existing airline/
hotel test typing errors. Other members' code/dependencies were not changed.
