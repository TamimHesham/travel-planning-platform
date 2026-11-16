# GEN-07 Administrative audit logging

Authoritative source: `Final_ SP1_Reviewed_Requirements.xlsx`, Mandatory sheet,
GEN-07: "The system shall keep an audit log of admin actions (suspensions,
deletions)." Its dependencies are ACC-15, ACC-16 and GEN-10. GEN-05 fixes list
page size at 10. The project PDF lists `GET /api/admin/audit-logs`.

## Implemented

- `AuditLogsModule` exports `AuditLogsService`; importing Task 8 modules can use
  `record({ actorId, action, targetType, targetId })` after successful authorization.
- The administrator ID must come from the authenticated backend principal,
  never a client-controlled body. This internal service does not authenticate
  callers or substitute for Member 1's guards.
- Records contain only actor ID, action, target type/ID and server-generated
  creation time. No passwords, tokens, request bodies or arbitrary metadata are
  accepted. IDs remain useful after the target is deleted; no target lookup is
  needed to preserve a deletion record.
- No update/delete methods or retention/TTL deletion are provided. Schema fields
  are immutable. This is application-level append-only behavior, not protection
  against direct privileged database writes.
- `list({ actorId?, action?, targetType?, targetId?, from?, to?, page? })` returns
  `{ items, total, page, pageSize: 10, totalPages }`. Dates are inclusive ISO 8601
  timestamps with timezones. Results sort by creation time then ID descending.
  Empty results have zero total pages. Out-of-range pages return empty items.
- DTO validation rejects unknown fields, invalid IDs/enums/dates and invalid
  pages. Storage/read failures propagate to the caller.
- DTOs include Swagger property descriptions and response models. These were
  tested by generating an OpenAPI document entirely offline with a mock model.

## Integration blocked

Member 1's JWT/authentication and administrator role guards are absent locally.
The controller intentionally has no HTTP handlers, so neither a public recording
endpoint nor an unguarded administrative listing is exposed. The future
`GET /api/admin/audit-logs` route must use those guards, the listing DTO and
`AuditLogPageDto` response documentation. Live Swagger and role tests are pending
that integration; the application's Swagger bootstrap was not changed.

ACC-15/ACC-16 suspension handlers and GEN-10 deletion/moderation handlers are
still scaffolds. They must call `record` when those separately approved Task 8
features are implemented. No actual actions are logged until they are wired.
Do not record a failed operation as a successful action, or swallow audit errors.
Atomicity between a domain mutation and its audit insert is not implemented;
coordinate a shared transaction/session or explicit failure recovery when wiring
the handlers. Do not claim a mutation was rolled back if audit persistence fails.

## Offline verification

From `backend`:

```text
node --experimental-vm-modules node_modules/jest/bin/jest.js --config src/audit-logs/jest.config.cjs --runInBand --no-cache
node_modules/.bin/tsc --project tsconfig.build.json --noEmit --incremental false
node_modules/.bin/tsc --project tsconfig.json --noEmit --incremental false --rootDir .
```

The local Jest config avoids the existing shared TypeScript `rootDir` blocker.
VM modules are needed for the installed Nest ESM packages on the local Node 24
runtime. Tests replace the Mongoose model and never import `AppModule`, read
environment files, start a listener, or connect to MongoDB. Database persistence,
indexes and real role enforcement remain unverified. Do not start the full app
against the shared database as part of these offline checks.
