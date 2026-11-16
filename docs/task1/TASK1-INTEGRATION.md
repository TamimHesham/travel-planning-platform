# Task 1 integration checkpoint — 16 November 2026

Source: official `Final_ SP1_Reviewed_Requirements.xlsx`, Mandatory sheet, and `SW description.pdf`.

This integration was applied to the uploaded develop snapshot, tested against the local server and Atlas database, and transferred into the original Git repository with file-hash verification. See TASK1-VERIFICATION.txt for results and limits.

## Implemented

| Requirement | Result |
| --- | --- |
| ACC-06, ACC-19 | Booking and blog authentication now delegates to the shared guard, enforcing token version, account status, inactivity and temporary-password restrictions. Existing cookie issuing remains unchanged. |
| ACC-07a | POST `/api/admin/users/:id/reset-password` accepts `{ "password": "<admin-chosen temporary password>" }`, stores a salted hash, invalidates sessions and requires a password change. Its response contains no password. The existing PATCH route that generates a temporary password remains available. |
| ACC-09 | Profile currency validation uses supported currencies from the seeded countries collection. |
| ACC-11 | Owner predicates remain on private itineraries and personal bookings. Added guarded provider-scoped `GET /api/hotels/:id/reservations` and `GET /api/flights/:id/bookings`. Scope comes from the verified account and persisted provider ownership, never from body/query identity fields. These are read-only summaries, not a full FLT-29 passenger export implementation. |
| ACC-12 | DELETE `/api/users/me` or `/api/users/profile` requires `{ "confirmed": true }`. Only active travelers may deactivate. Upcoming or ongoing confirmed flights/stays block deactivation. Successful deactivation invalidates sessions and transactionally hides posts/public itineraries. Comments retain their text and display Deleted user; reviews expose the same display name through `authorName`. Suspended users' content remains visible. |
| ACC-13 | Moderator creation checks that the assigned provider exists and stores the corresponding airline ID for airline moderators. A hotel can first be created without a moderator, then linked through the existing moderator-creation endpoint. Hotel authorization recognizes the account's assignedProviderId. Legacy hotel assignments remain supported. |
| ACC-14 | GET `/api/admin/accounts` uses the validated, allowlisted, searchable/filterable account listing with pages of 10. Existing user routes remain available. |
| ACC-15 | PATCH `/api/admin/providers/hotel/:id/deactivate` or `/reactivate`, and the corresponding airline routes, change only provider activity. Flight search excludes inactive airlines. Existing hotel search and booking checks enforce activity. Confirmed bookings remain unchanged. Affected moderators and confirmed-booking users receive notifications in the same transaction. |
| ACC-15, ACC-16 | Account suspend/reactivate routes also exist under `/api/admin/accounts/:id/...` and write notifications with the status/audit change. Moderator suspension does not change provider activity. |
| ACC-17 | Real combined flight/hotel booking inspection replaces the empty placeholder. Filtering, total counts, sorting and pagination happen in MongoDB. Each page has 10 rows. Date filters use inclusive UTC travel-start dates. A round trip is one booking; the admin overview shows its outbound provider/start and final arrival. Provider flight inspection uses the requested segment. |
| GEN-07 | Audit recording supports transaction sessions. GET `/api/admin/audit-logs/search` exposes the validated filterable audit listing. The legacy listing route remains available with fixed pages of 10. |

Authentication, registration, lockout, password changes and admin seeding retain their existing implementations. The password reset, deactivation, account-status and provider-status operations require Atlas transaction support and fail if their transaction cannot complete.

`bookingFence` is an internal counter. Deactivation and booking hold/confirmation write the same account document inside their transactions. Provider status and hold/confirmation also write the same provider document. MongoDB write conflicts then serialize those decisions. No confirmed booking is cancelled by account/provider status operations.

Task 8's old planning-only account services remain in the repository for historical tests. Active HTTP routes use the concrete persistence implementations documented above; those old planning methods are not proof of live integration.

## Verification

See `TASK1-VERIFICATION.txt` for the actual check results. The automated suites use mocked persistence for transaction/HTTP boundaries. An additional temporary aggregation emulator check exercised mixed flight/hotel pagination, filtering and response projections. It is not a live MongoDB test. A complete AppModule dependency-injection check uses an isolated fake database connection.

The shared Jest configuration now provides the `jest` global to older suites under the existing ESM runner. The reference-data CLI entrypoint checks are safe when imported by ESM tests, and its loader resolves the source dataset for those tests.

## Apply and verify locally

Apply the package's `Apply-Task1Patch.ps1` from the repository root. It verifies that target files still match the uploaded snapshot, creates a feature branch when starting on develop, and saves backups outside the repository before copying files. If it refuses a mismatch, do not overwrite the affected files manually: send the mismatch output for reconciliation.

From `backend`:

```powershell
npm run build
npm test -- --runInBand
npm run start:dev
```

Leave the server running. In another PowerShell terminal, also in `backend`:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\task1\Test-Task1Live.ps1
```

The live check prompts locally for seeded administrator credentials. It creates one temporary traveler, a published post and a public itinerary, exercises the workflow, then soft-deactivates that account. If the check fails halfway, those disposable records may remain. Their account ID is printed so they can be identified. Never paste credentials or .env contents into chat.

## Live verification completed

The account smoke, provider/moderator, booking-blocker, account-edge,
deleted-user display and populated booking/provider integration checks passed.
See `TASK1-VERIFICATION.txt` for evidence, fixture cleanup and verification limits.

Reusable scripts are preserved in `backend/scripts/task1/`.
Run the Node scripts from the backend directory. FinalIntegration requires
TASK1_TEST_ADMIN_EMAIL and TASK1_TEST_ADMIN_PASSWORD supplied locally through
environment variables. Never commit credentials.

ACC-10 belongs to Milestone 2. Optional email verification/recovery remains
outside mandatory Task 1 closure. Full payment/inventory workflows and
concurrency stress behavior are separate verification work.

## Remaining project work

The rest of Milestone 1 still needs a separate integration pass. In particular, `backend/src/payments/booking-gateways.provider.ts` still constructs unavailable flight/hotel adapters, flight reporting methods still throw integration errors, and Task 8's moderation reader/persistence remains unavailable. Provider summaries added here do not implement passenger CSV export. Hotel/review lifecycle and other module acceptance criteria must be checked against their own requirements. Build success and unit-test counts do not establish completion of these workflows.
