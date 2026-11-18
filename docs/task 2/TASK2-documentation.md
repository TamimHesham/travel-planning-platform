# TASK 2 --- Technical Documentation

## Member 2: Airlines, Flights & Inventory

**Project:** Software Project I --- Travel Planning and Booking Platform **Repository:** `travel-planning-platform` **Backend:** NestJS / TypeScript **Database integration observed:** Mongoose / MongoDB **Document status:** Implementation audited against repository on 2026-11-17. Older notes below record earlier checkpoints and are superseded when conflicting. **Last updated:** 2026-11-17

## Current Task 2 completion audit (2026-11-17)

The code paths for airline profiles and moderator ownership, airline logo upload/serving, cancellation policies, flight CRUD and schedule conversion, cabin inventory, search/filter/sort, details, availability, passenger reports, and booking integration have been inspected. Task 4's booking service remains the owner of holds and seat claims; Task 2 delegates inventory counts and safe cabin edits to that service.

Cabin inventory includes free checked-bag count and per-bag weight data. An airline-level `PUT /api/airlines/:id/baggage-policy` manages the extra-bag price and per-passenger limit; booking snapshots use the policy active when the hold is created. Cabin changes and booking snapshots enforce the configured `PLATFORM_CURRENCY` (default `EGP`). Swagger documents flight search query parameters, cabin and flight payloads, and moderator cookie authentication.

Verification performed on 2026-11-17: `npm run build` passed; `npm run lint -- --quiet` passed; `npm test -- --runInBand` passed (27 suites, 549 tests); and `git diff --check` passed. The disposable live acceptance script `backend/scripts/verify-task2-live.cjs` passed all 64 checks against the configured MongoDB and running API, then removed its fixtures and uploaded test logo. In addition to airline and inventory checks, live checks covered round-trip search and booking, invalid segment order, adult/child/infant validation, infant fare and seat treatment, price/duration/departure sorting, inclusive fare boundaries, baggage count/weight/price boundaries, cancellation-tier validation and snapshots, zero-refund cancellation, reports, notifications, and ownership. A preceding smoke check confirmed the airport list and Swagger routes; the eight airport records match the university project-description mock data the user identified. The live fixture simulates confirmed bookings directly; it does not verify a successful Stripe payment or external Stripe refund. App startup reports that `STRIPE_SECRET_KEY` is missing.

### Requirement traceability and evidence needed

| Requirement | Current code evidence | Verification status / remaining gap |
|---|---|---|
| FLT-01 Airline profile | Airlines controllers/services; admin creation, assignment, assigned-moderator edit, logo upload/serve | Live passed: create/assign, assigned edit, wrong-airline policy denied, upload and public retrieval. |
| FLT-02 Airport reference data | Airport schema, read-only APIs and `scripts/seed-airports.ts` | Airport list returned the 8 airports in the university project-description mock dataset, including the listed IANA zones. |
| FLT-03 Flight creation | Flight service validates airports, local times, UTC ordering, past dates and duplicates | Live passed: valid create and duplicate rejection. Unit/DTO tests cover validation; invalid-local-time and past-date cases not separately exercised live. |
| FLT-04 Cabin inventory | Cabin schema/DTO and moderator add/update/remove routes | Live passed: create, duplicate rejection, and capacity reduction below active holds rejected. Other field/category boundaries have unit/DTO coverage; booked-seat reduction not separately exercised live. |
| FLT-05 Flight updates | Schedule update and Task 4 cabin-capacity transaction; booking snapshots preserve prior fare | Live passed: schedule propagation, fare snapshot, airport-change rejection after booking, and schedule notification. |
| FLT-06 Flight cancellation | Moderator cancellation, Task 4 cancellation/hold release, Task 5 refund and notification calls | Live passed: provider cancellation, 100% refund amount recorded, inventory release, and cancellation report. External Stripe refund is not verified: no `STRIPE_SECRET_KEY` or real successful payment fixture. |
| FLT-08 Extra baggage | Airline baggage policy API, cabin free-weight rule, booking validation/pricing | Live passed: fee calculation, exact per-passenger bag limit, max per-bag weight, rejection above either limit, and one weight required per bag. |
| FLT-09 Cancellation tiers | Airline policy schema/DTO/service; policy snapshot loaded when hold is created | Live passed: duplicate threshold and percentages outside 0–100 rejected; 0/100 boundaries accepted; tiers sorted; highest applicable tier and no-applicable-tier behavior verified; older booking retained its policy snapshot after policy update. |
| FLT-11 Search | Public search filters active airlines, scheduled future flights, route, local date and authoritative availability | Live passed: result search, hold-aware availability and insufficient-seat filtering. No-result and booked-seat search cases remain live checks. |
| FLT-12 Round trip/passenger rules | Search supports trip type/people; Task 4 handles two segments, infants, age and adult/infant limits | Live passed: outbound/return search and booking, required/ordered dates, return segment after outbound arrival, adult and infant-count rules, age/type validation, infant fare and no infant seat claim. |
| FLT-15 Price/filter/sort | Inclusive cabin price filters and price/duration/departure sorting | Live passed: ascending price, ascending duration, descending departure, exact inclusive price edge, outside-range exclusion, and `minPrice > maxPrice` rejection. Descending price sorting also passed. |
| FLT-17 Flight details | Public detail projection includes airports, local/UTC schedule, cabin rules, live availability and cancellation policy | Live passed: cabin rules and current availability exposed. Privacy projection and all populated values were not exhaustively checked. |
| FLT-29 Moderator reports | Scoped booking report and CSV routes enforce assigned-airline ownership | Live passed: authorized moderator report, passenger CSV rows, and cancelled booking. Wrong-airline report/export and pagination remain live checks. |
The official API examples also list `/api/airports`, `POST /api/flights/:id/cancel`, `PUT /api/airlines/:id/{baggage-policy,cancellation-policy}`, and `/api/flights/:id/{bookings,passengers/export}`. These route forms are implemented alongside the existing paths.

**Current status:** Task 2 implementation and the targeted live acceptance checks are complete for the listed Task 2 behavior. Actual Stripe refund execution remains an integration dependency requiring test credentials and a successful Stripe payment. Other unexercised validation details remain covered by automated tests or source inspection as indicated above.

This audit supersedes earlier checkpoint statements in Sections 12 and 13 that say inventory integration is pending, reports return 501, or implementation has not been inspected.

------------------------------------------------------------------------

## 1. Document purpose and status conventions

This document is the technical record for Member 2's task. It must be updated throughout development and must describe the actual repository, not an idealized implementation.

Use these status labels:

-   **Specified:** stated in the supplied project requirements.
-   **Planned:** proposed design, not yet implemented or approved.
-   **Implemented:** present in the repository and inspected.
-   **Tested:** a test or verification was actually executed and its
result recorded.
-   **Pending verification:** evidence is not yet available.
-   **Out of scope:** owned by another member, but may be an integration
dependency.

Do not mark a feature implemented or tested based only on a folder name, a planned endpoint, or generated code that has not been run.

## 2. Member 2 scope

Member 2 is responsible for:

1.  Creating airline, airport, flight, cabin inventory and airline
policy schemas.
2.  Implementing airline moderator management of the assigned airline,
flights, cabin classes, prices, baggage rules and cancellation policies.
3.  Implementing one-way and round-trip flight search, filtering,
sorting and flight details.
4.  Implementing flight updates, schedule changes and cancellations.
5.  Implementing flight inventory availability and moderator
booking/passenger reports.
6.  Coordinating inventory operations with Member 4.

### 2.1 Primary requirement mapping

The following IDs were identified from the supplied requirements material as Member 2's primary flight requirements. The full acceptance criteria must be checked against the official workbook during implementation.

ID       Scope                                         Initial status -------- --------------------------------------------- ---------------- FLT-01   Airline creation/profile management           Specified FLT-02   Airport reference data                        Specified FLT-03   Flight creation                               Specified FLT-04   Cabin categories and inventory setup          Specified FLT-05   Flight and cabin updates                      Specified FLT-06   Flight cancellation                           Specified FLT-08   Extra baggage rules                           Specified FLT-09   Cancellation policies                         Specified FLT-11   Flight search                                 Specified FLT-12   Round-trip and passenger-type search rules    Specified FLT-15   Price filtering and sorting                   Specified FLT-17   Flight details                                Specified FLT-29   Airline moderator booking/passenger reports   Specified

**Source note:** These IDs and summaries are based on the supplied project requirements document and the analysis performed from it. Before implementation, verify every field, edge case, acceptance criterion and mandatory/optional classification directly against the workbook.

### 2.2 Member 4 ownership and integration boundary

Member 4 owns the flight and hotel booking systems, including:

-   Flight booking, passenger and hotel booking schemas.
-   Flight booking creation and passenger details.
-   Baggage selection during booking.
-   Booking history and e-ticket generation.
-   Temporary flight inventory holds, expiry and concurrency protection.
-   Hotel reservations.
-   Booking cancellation, ownership validation and booking status
transitions.
-   Payment/refund coordination with Member 5.

Member 2 owns flight and cabin setup, airline policies, flight management, search/details, availability exposure and moderator reports. Member 2 must not create a duplicate booking/hold lifecycle.

### 2.3 Other team dependencies

--------------------------------------------------------------------- Area                               Integration needed ---------------------------------- ---------------------------------- Authentication/users               Identify the authenticated moderator and assigned airline

Reference data                     Airport dataset and seed process

Notifications                      Notify affected users of schedule changes/cancellations where required

Flight bookings (Member 4)         Holds, booked seats, passenger and booking records

Payments/refunds (Member 5)        Refund consequences of flight cancellation

Audit logs                         Record sensitive moderator actions if required by shared requirements

Common/shared modules              Shared validation, pagination, guards and utilities ---------------------------------------------------------------------

## 3. Repository baseline

### 3.1 Structure observed from screenshots

``` text
travel-planning-platform/
└── backend/
    ├── node_modules/
    ├── src/
    │   ├── admin/
    │   ├── airlines/
    │   ├── audit-logs/
    │   ├── auth/
    │   ├── blog/
    │   ├── common/
    │   ├── flight-bookings/
    │   ├── flights/
    │   ├── hotel-bookings/
    │   ├── hotels/
    │   ├── itineraries/
    │   ├── notifications/
    │   ├── payments/
    │   ├── reference-data/
    │   ├── refunds/
    │   ├── users/
    │   ├── app.controller.spec.ts
    │   ├── app.controller.ts
    │   ├── app.module.ts
    │   ├── app.service.ts
    │   └── main.ts
    ├── test/
    ├── .env.example
    ├── .prettierrc
    ├── jest.config.ts
    ├── nest-cli.json
    ├── package.json
    ├── package-lock.json
    └── README.md
```

This is a screenshot-derived structure, not yet a verified complete file listing.

### 3.2 Technologies observed in pasted package.json

Package/technology        Observed purpose ------------------------- ----------------------------- NestJS 12                 Backend framework TypeScript 6              Backend language `@nestjs/mongoose`        NestJS Mongoose integration `mongoose`                MongoDB object modeling `@nestjs/config`          Configuration support `class-validator`         DTO validation `class-transformer`       DTO transformation `@nestjs/swagger`         API documentation Passport / JWT packages   Authentication integration Jest / Supertest          Unit and end-to-end testing Multer                    File upload handling Prettier / Oxlint         Formatting and linting

The presence of a dependency does not prove that its functionality is configured or used.

### 3.3 AppModule observations

The supplied `app.module.ts` imports feature modules including `AirlinesModule`, `FlightsModule`, `FlightBookingsModule`, `ReferenceDataModule`, `AuthModule`, `UsersModule`, `NotificationsModule`, `PaymentsModule`, `RefundsModule`, `AuditLogsModule` and `CommonModule`.

This indicates an existing feature-module structure. Actual provider imports, schema registration and dependency direction remain to be inspected.

### 3.4 Initial repository inspection checklist

---------------------------------------------------------------------- Item                                Status ----------------------------------- ---------------------------------- Top-level structure from            Reviewed screenshots

package.json                        Supplied and reviewed

app.module.ts                       Supplied and reviewed

main.ts                             Partially supplied; full bootstrap configuration needs inspection

airlines module files               Pending

flights module files                Pending

reference-data module files         Pending

flight-bookings module files        Pending

auth and users module files         Pending

common module files                 Pending

Mongoose connection configuration   Pending

Existing                            Pending schemas/services/controllers/DTOs

Existing tests                      Pending

Git ownership/branch conventions    Pending ----------------------------------------------------------------------

## 4. Functional requirements and behavior notes

This section records the current analysis. Exact acceptance criteria must be verified against the official workbook before coding.

### 4.1 FLT-01 --- Airline management

Expected capabilities: - Admin creates an airline profile. - Airline moderator views/updates only the airline assigned to that moderator. - Airline profile includes airline name, airline code and logo, as specified in the project material. - Authorization must be enforced on the backend.

Questions to verify: - Exact uniqueness rule for airline code/name. - Exact admin and moderator permissions. - Whether airline activation/deactivation fields are specified. - Logo upload contract and storage mechanism.

### 4.2 FLT-02 --- Airport reference data

Expected airport information includes: - IATA code. - Airport name. - City. - Country. - IANA time zone.

Airport records are reference data, loaded through the project's seed/reference-data mechanism. Flight endpoints should use valid airport records rather than accepting arbitrary airport text.

Pending: inspect the supplied airport dataset, exact field names, seed scripts and lookup API acceptance criteria.

### 4.3 FLT-03 --- Flight creation

Expected flight information includes: - Flight number. - Departure airport. - Arrival airport. - Departure date/time. - Arrival date/time.

Rules identified in the requirements analysis: - Departure and arrival airports must differ. - Arrival must be after departure when interpreted as actual instants (UTC). - Departure cannot be in the past. - Flight number uniqueness is scoped to the airline and departure date, as specified in the project material.

Verify exact date/time input format and validation responses against the workbook.

### 4.4 FLT-04 --- Cabin categories and inventory setup

The four categories identified are: - Economy - Premium Economy - Business - First

Each category may appear at most once per flight. The analyzed requirements describe positive seat capacity and price, free baggage allowance and maximum bag weight.

Do not invent extra cabin categories or fields. Confirm exact field constraints in the workbook.

### 4.5 FLT-05 --- Flight and cabin updates

The analyzed requirements include updates to flight schedule and cabin price/capacity.

Important consistency constraints identified: - If bookings exist, airport changes may be restricted. - Capacity must not be reduced below seats already booked or held. - A price update must not retroactively change the price of an existing booking. - Schedule changes may require passenger notifications.

The exact behavior and definitions of "booked" and "held" must be aligned with Member 4's implementation.

### 4.6 FLT-06 --- Flight cancellation

The analyzed workflow applies to flights in the allowed cancellable status (identified as Scheduled in the prior analysis).

Flight cancellation is a cross-module operation: 1. Validate moderator ownership and flight state. 2. Record/perform the flight cancellation.
3. Remove the flight from future search/bookability. 4. Coordinate
cancellation of affected confirmed bookings with Member 4. 5. Coordinate refund handling with Member 5. 6. Coordinate release/handling of pending holds with Member 4. 7. Trigger required notifications. 8. Preserve an auditable record where required.

Do not implement booking cancellation or refund calculations independently inside the flight module.

### 4.7 FLT-08 --- Extra baggage rules

The analysis identified: - Extra-bag price. - Maximum number of extra bags per passenger. - Weight restrictions based on the cabin allowance/rules.

Member 2 owns airline policy configuration. Member 4 owns collecting and applying the passenger's baggage selection during booking.

### 4.8 FLT-09 --- Cancellation policies

The analysis identified policy tiers containing: - Days-before-departure threshold. - Refund percentage.

The analyzed validation includes non-negative integer thresholds, unique thresholds and refund percentages from 0 to 100.

Member 2 owns policy configuration. Member 4 and Member 5 must use the agreed policy data when handling booking cancellation and refunds.

### 4.9 FLT-11 --- Flight search

Search behavior includes: - Departure airport. - Arrival airport. - Departure date interpreted in the departure airport's local time. - Passenger quantities. - Scheduled flights from active airlines. - Sufficient available seats for the requested passenger count/cabin.

Availability must account for both booked seats and active holds. Member 4 owns the hold lifecycle and concurrency-safe reservation behavior. The final search implementation must consume the authoritative availability result.

### 4.10 FLT-12 --- Round-trip and passenger-type rules

The analysis identified: - One-way and round-trip search. - Outbound and return flight options for round trips. - Adult, child and infant categories based on the project's age rules. - At least one adult. - Infant count cannot exceed adult count. - Passenger age/type validation using date of birth. - Optional cabin filter, if specified by the workbook.

Member 2 implements search-side behavior. Member 4 owns booking-side passenger records and booking validation. Round-trip booking representation must be agreed with Member 4.

### 4.11 FLT-15 --- Price filtering and sorting

Analyzed filters/sorts: - Minimum price. - Maximum price. - Inclusive price boundaries. - Price sorting. - Duration sorting. - Departure-time sorting. - Reject minimum price greater than maximum price.

Verify whether price means per passenger, per cabin, or total requested-party price according to the workbook.

### 4.12 FLT-17 --- Flight details

The analyzed details include: - Airline and flight number. - Departure and arrival airports. - Local departure and arrival times. - Duration. - Cabin categories and prices. - Remaining seats. - Baggage allowance. - Airline cancellation policy.

The response must not expose private passenger or booking data to public users.

### 4.13 FLT-29 --- Moderator booking/passenger reports

The analyzed reporting scope includes: - Bookings for a moderator's airline flight. - Booking reference. - Passenger names. - Cabin. - Seat/passenger quantity. - Booking status. - Remaining seats by cabin. - Passenger list export, identified as CSV.

Member 4 owns booking and passenger records. Member 2 owns the moderator-facing report endpoint/behavior. Access must be restricted to the moderator's assigned airline.

### 4.14 --- Merged Member 4 integration status

The Task 2 flight module now consumes Member 4's authoritative booking
service without duplicating booking or hold state:

- Search filters cabins using booked seats and unexpired holds.
- Flight details expose booked, held and available seats per cabin.
- Search seat requirements count adults and children; infants do not occupy
  seats. Past Scheduled flights are excluded from search, and a background
  update marks them Departed.
- Cabin-capacity reductions are rejected when they fall below the booked
  plus held seat count; removal of an occupied cabin is also rejected.
- Flight schedule, cabin and cancellation mutations are limited to future
  Scheduled flights. Airports cannot be changed after a seat is booked or
  held.
- Flight cancellation delegates affected-booking updates and refund
  coordination to the booking service, then invokes the shared Stripe refund
  service for confirmed bookings.
- Allowed schedule changes delegate booking snapshot updates and
  create in-app notifications for confirmed passengers.
- Airline moderators can retrieve a paginated per-flight booking report
  and download its passenger list as an attachment with `text/csv`, with
  airline ownership enforced before delegation.

If the booking service rejects a cancellation or schedule change, the flight
record is restored to its previous state. Provider cancellation returns
booking updates and refund outcomes. Notification write failures are logged;
the cancellation response also lists notification failures. Cabin capacity
updates and removal use booking-service transactions that share a per-flight
inventory fence with hold creation, so the capacity check and mutation are
serialized with concurrent holds.

Verification after the integration changes:

- Backend build passed.
- Lint passed; remaining warnings are in untouched modules.
- Backend startup and MongoDB Atlas connection passed.
- Swagger lists the passenger CSV response as `text/csv`.
- Public search returned HTTP 200 with an empty result for a valid CAI-LHR
  search; the database currently has no matching scheduled flights.
- Search with required fields omitted returned HTTP 400.
- An unauthenticated moderator booking-report request returned HTTP 401.
- Authenticated moderator mutations/reports and Stripe refund execution were
  not exercised; the local environment has no Stripe secret or test moderator
  credentials.

## 5. Proposed domain model --- not yet approved

The five schema areas in Member 2's assignment are:

1.  Airline
2.  Airport
3.  Flight
4.  Cabin inventory
5.  Airline policy

The following is a design inventory, not a final Mongoose schema. Exact property names, types, required flags, indexes, embedded/reference decisions and timestamps must be decided after inspecting existing code and the requirements workbook.

### 5.1 Airline

Potential conceptual data: - Airline identity and display name. - Airline code. - Logo reference. - Active/status information if required. - Assigned moderator reference, or relationship through the user model. - Policy relationship(s).

Decisions pending: - Whether moderator assignment is stored on Airline or User. - Whether policies are embedded or referenced. - Exact unique indexes and soft-deactivation behavior.

### 5.2 Airport

Conceptual data: - IATA code. - Name. - City. - Country. - IANA time zone.

Likely reference-data behavior: - Seeded from the official dataset. - Read-only through ordinary user-facing endpoints. - Indexed for airport-code and search lookups.

### 5.3 Flight

Conceptual data: - Airline reference. - Flight number. - Departure airport reference. - Arrival airport reference. - Departure instant. - Arrival instant. - Flight lifecycle status. - Cabin inventory relationship.

Decisions pending: - Exact status enum and transition rules. - Unique compound index. - Whether schedule data is stored as UTC Date values and how local input is represented/validated. - Whether cabin inventory is embedded or stored separately.

### 5.4 Cabin inventory

Conceptual data: - Cabin category. - Total capacity. - Price. - Free baggage allowance. - Maximum weight per bag. - Availability derived from capacity, booked seats and held seats.

Critical ownership boundary: - Member 2 owns cabin setup and capacity/pricing configuration. - Member 4 owns temporary holds, hold expiry, concurrency protection and booking consumption. - A single authoritative inventory operation/state must be agreed. Do not maintain competing seat counters in both modules.

### 5.5 Airline policy

Conceptual data: - Baggage allowance/rules. - Extra-baggage price and limit. - Cancellation policy tiers. - Airline relationship.

Decisions pending: - Exact schema shape. - Whether policy versions/snapshots are required for historical bookings. - How Member 4/Member 5 consume the policy and preserve booking-time terms.

## 6. Proposed relationships

Conceptual relationships:

``` text
Airline
  ├── assigned moderator relationship
  ├── Airline policy
  └── Flights
        ├── Departure Airport
        ├── Arrival Airport
        └── Cabin Inventory
              ├── capacity and price (Member 2)
              └── holds/booked consumption (Member 4)

Flight
  └── Flight Bookings (Member 4)
        ├── Passengers (Member 4)
        └── Payment/refund relationship (Member 5)
```

This is a domain relationship sketch, not a confirmed MongoDB collection design.

## 7. API inventory

The project description's expected endpoints were identified as follows. They are an endpoint inventory, not proof that these routes currently exist. Verify exact paths, request/response DTOs, status codes and access rules against the official workbook and repository.

### 7.1 Airline endpoints

------------------------------------------------------------------------------------ Method        Path                                      Purpose        Owner ------------- ----------------------------------------- -------------- ------------- POST          `/api/airlines`                           Create airline Member 2 / admin flow

GET           `/api/airlines/:id`                       Retrieve       Member 2 airline

PATCH         `/api/airlines/:id`                       Update airline Member 2

PUT           `/api/airlines/:id/baggage-policy`        Update baggage Member 2 policy

PATCH         `/api/airlines/:id/cancellation-policy`   Upsert          Member 2 cancellation policy ------------------------------------------------------------------------------------

### 7.2 Airport endpoints

----------------------------------------------------------------------- Method            Path              Purpose           Owner ----------------- ----------------- ----------------- ----------------- GET               `/api/airports`   Search/list       Member 2/shared airport reference reference data data

-----------------------------------------------------------------------

### 7.3 Flight endpoints

--------------------------------------------------------------------------------------- Method        Path                                 Purpose              Owner ------------- ------------------------------------ -------------------- --------------- POST          `/api/flights`                       Create flight        Member 2

GET           `/api/flights/search`                Search flights       Member 2, depends on Member 4 availability

GET           `/api/flights/:id`                   Flight details       Member 2

PATCH         `/api/flights/:id`                   Update flight        Member 2

POST          `/api/flights/:id/cancel`            Cancel flight        Member 2 orchestration with Members 4/5

POST          `/api/flights/:id/cabins`            Add cabin            Member 2 category/inventory

PATCH         `/api/flights/:id/cabins/:cabinId`   Update cabin         Member 2 ---------------------------------------------------------------------------------------

### 7.4 Moderator report endpoints

-------------------------------------------------------------------------------- Method        Path                                   Purpose       Owner ------------- -------------------------------------- ------------- ------------- GET           `/api/flights/:id/bookings`            View flight   Member 2 bookings      endpoint; Member 4 data

GET           `/api/flights/:id/passengers/export`   Export        Member 2 passenger     endpoint; list          Member 4 data --------------------------------------------------------------------------------

### 7.5 Member 4 endpoints --- integration reference only

------------------------------------------------------------------------------- Method        Path                                  Purpose       Owner ------------- ------------------------------------- ------------- ------------- POST          `/api/flight-bookings/hold`           Create        Member 4 temporary hold

POST          `/api/flight-bookings`                Create        Member 4 booking

GET           `/api/flight-bookings`                List user's   Member 4 bookings

GET           `/api/flight-bookings/:id`            Booking       Member 4 details

POST          `/api/flight-bookings/:id/cancel`     Cancel        Member 4 individual booking

GET           `/api/flight-bookings/:id/e-ticket`   Retrieve      Member 4 e-ticket -------------------------------------------------------------------------------

Do not duplicate Member 4 endpoints in Member 2's module unless the team explicitly changes ownership.

## 8. Inventory integration contract

### 8.1 Shared definitions

The modules must agree on: - What counts as a booked seat. - What counts as an active held seat. - When a hold expires. - When a held seat becomes booked. - When seats are released. - How cancelled flights affect active holds. - How capacity changes are validated. - Which database operation is authoritative.

Conceptual availability formula:

``` text
Available seats = Total capacity - Booked seats - Active held seats
```

This formula must be implemented consistently and protected against concurrent booking requests.

### 8.2 Responsibility split

----------------------------------------------------------------------- Operation               Member 2                Member 4 ----------------------- ----------------------- ----------------------- Define cabin            Owns                    Consumes category/capacity

Set cabin price         Owns                    Reads at booking time

Configure baggage rules Owns                    Applies to passenger selection

Configure cancellation  Owns                    Uses in booking policy                                          cancellation flow

Display flight          Owns search/details     Supplies authoritative availability            integration             hold/booking state

Create hold             No duplicate            Owns implementation

Expire hold             No duplicate            Owns implementation

Concurrency protection  Coordinate contract     Owns booking reservation logic

Convert hold to         No duplicate            Owns, coordinated with confirmed booking       implementation          payment

Cancel whole flight     Owns flight-level       Processes affected orchestration           bookings/holds -----------------------------------------------------------------------

### 8.3 Required coordination questions

Record the agreed answer with Member 4 before implementing the integration:

1.  Is cabin inventory embedded in Flight or stored separately?
2.  Which service owns the authoritative atomic seat reservation
operation?
3.  How are active holds represented and queried?
4.  How does Member 2's search obtain booked and held quantities?
5.  How are hold expiry and release reflected in availability?
6.  How does flight cancellation notify Member 4 and prevent new holds?
7.  How are capacity reductions checked against booked and held seats?
8.  How are round-trip segments represented?
9.  How are price and policy snapshots preserved for existing bookings?
10. What happens if payment succeeds but booking confirmation fails?

## 9. Security and authorization checklist

At minimum, inspect and verify: - Only authorized admins can create airlines if that is the specified role rule. - Airline moderators can manage only their assigned airline. - Every flight mutation verifies that the flight belongs to the moderator's airline. - Cabin mutations verify the parent flight and airline ownership. - Policy mutations verify airline ownership. - Report endpoints do not expose another airline's bookings/passengers. - Public search/details responses do not leak private booking data. - Input validation occurs server-side. - Destructive actions follow the required confirmation/lifecycle process.

The exact role names, guards, decorators and user fields must be taken from the existing authentication implementation.

## 10. Testing strategy

No tests have been executed for Member 2's features at the time this document was created. The following is the planned test matrix.

### 10.1 Airline tests

-   Admin can create a valid airline.
-   Invalid/missing required fields are rejected.
-   Duplicate airline code follows the specified uniqueness rule.
-   Moderator can retrieve/update their assigned airline.
-   Moderator cannot retrieve/update another airline.
-   Unauthorized users cannot access protected mutation endpoints.
-   Logo upload follows the configured shared upload mechanism.

### 10.2 Airport/reference-data tests

-   Seed process loads valid airport data.
-   Airport lookup by IATA code works.
-   Invalid airport codes are rejected in flight creation/search.
-   Airport reference data cannot be modified through unauthorized
public routes.
-   IANA time-zone data is preserved.

### 10.3 Flight creation tests

-   Valid flight is created.
-   Same departure and arrival airport is rejected.
-   Arrival before or equal to departure is rejected.
-   Past departure is rejected.
-   Duplicate flight number within the specified airline/date scope is
rejected.
-   Invalid/nonexistent airline or airport references are rejected.
-   Moderator cannot create a flight for another airline.

### 10.4 Cabin tests

-   Each allowed category can be added once.
-   Duplicate category on the same flight is rejected.
-   Unsupported category is rejected.
-   Zero/negative capacity is rejected.
-   Zero/negative price is rejected.
-   Invalid baggage allowance/weight is rejected.
-   Moderator cannot modify cabins of another airline's flight.

### 10.5 Update and schedule tests

-   Valid schedule update succeeds.
-   Invalid time ordering is rejected.
-   Capacity cannot fall below booked plus active held seats.
-   Existing booking price remains unchanged after a cabin price update.
-   Airport changes follow the specified restriction when bookings
exist.
-   Required notifications are triggered for relevant schedule changes.

### 10.6 Cancellation tests

-   Allowed flight status can be cancelled.
-   Disallowed status cannot be cancelled.
-   Cancelled flight is excluded from search.
-   Repeated cancellation behaves according to the specified transition
rules.
-   Member 4 is invoked/coordinated for affected bookings and holds.
-   Member 5 refund flow is coordinated for affected confirmed bookings.
-   Notifications/audit records are produced where required.
-   Failure in a dependent operation does not leave the system in an
undocumented inconsistent state.

### 10.7 Search tests

-   Valid one-way search returns matching scheduled flights.
-   Departure and arrival filters work.
-   Departure date uses departure airport local date.
-   Inactive airlines are excluded.
-   Cancelled/non-scheduled flights are excluded as specified.
-   Insufficient availability is excluded.
-   Adult/child/infant constraints are validated.
-   Round-trip search returns compatible outbound/return options.
-   Minimum and maximum prices are inclusive.
-   Minimum greater than maximum is rejected.
-   Price, duration and departure-time sorting work.
-   Empty results produce the specified no-results response.
-   Pagination works if required by shared requirements.

### 10.8 Flight details and reports

-   Flight details include required public fields.
-   Local times and duration are correct.
-   Cabin availability and policies are included.
-   Public response does not expose private passenger data.
-   Moderator can inspect bookings for their own airline.
-   Moderator cannot inspect another airline's bookings.
-   CSV export contains required fields and correct escaping/format.
-   Empty report behavior follows requirements.

### 10.9 Test evidence log

------------------------------------------------------------------------- Date          Requirement   Test           Result        Evidence/notes name/command ------------- ------------- -------------- ------------- ---------------- Pending       ---           No tests       Not tested    Add actual executed yet                 results during development

-------------------------------------------------------------------------

## 11. Implementation file register

This register must be filled after the actual source files are inspected.

----------------------------------------------------------------------------------- File/path                Existing or   Purpose                        Status planned ------------------------ ------------- ------------------------------ ------------- `src/airlines/`          Existing      Airline module                 Contents folder                                       pending inspection

`src/flights/`           Existing      Flight module                  Contents folder                                       pending inspection

`src/reference-data/`    Existing      Airport/reference data         Contents folder                                       pending inspection

`src/flight-bookings/`   Existing      Booking integration            Contents folder;                                      pending Member 4 area                                inspection

`src/auth/`              Existing      Authentication/authorization   Contents folder                                       pending inspection

`src/users/`             Existing      User/moderator data            Contents folder                                       pending inspection

`src/common/`            Existing      Shared infrastructure          Contents folder                                       pending inspection -----------------------------------------------------------------------------------

For each implementation change, record: - File path. - Requirement ID. - What changed. - Why it changed. - Related API/schema. - Test evidence. - Pull request/commit reference if applicable.

## 12. Open decisions and blockers

-   [ ] Inspect actual `airlines` files.
-   [ ] Inspect actual `flights` files.
-   [ ] Inspect actual `reference-data` files and airport dataset.
-   [ ] Inspect Member 4's `flight-bookings` files.
-   [ ] Inspect auth guards, decorators and moderator assignment model.
-   [ ] Locate MongoDB connection and Mongoose schema registration.
-   [ ] Verify exact Excel acceptance criteria and mandatory/optional
labels.
-   [ ] Agree on cabin inventory persistence model.
-   [ ] Agree on authoritative inventory availability/hold contract.
-   [ ] Agree on flight cancellation orchestration with Members 4 and 5.
-   [ ] Confirm notification and audit-log interfaces.
-   [ ] Finalize schema fields, indexes and validation.
-   [ ] Finalize request/response DTOs and error conventions.

### 12.1 FLT-04 implementation status

FLT-04 cabin inventory is implemented using bounded embedded inventory on the
existing `Flight` document. Supported categories are Economy, Premium Economy,
Business and First. Each cabin stores total seats, price, ISO-style currency
code and free baggage allowance.

The flight module now provides protected moderator endpoints:

- `GET /api/flights/:flightId/cabins`
- `POST /api/flights/:flightId/cabins`
- `PATCH /api/flights/:flightId/cabins/:category`
- `DELETE /api/flights/:flightId/cabins/:category`

The endpoints validate cabin values, prevent duplicate categories, normalize
currency and category input, and verify that the authenticated moderator is
assigned to the airline operating the flight. Booking counts, active holds,
hold expiry and concurrency-safe availability remain outside this change and
must be supplied by Member 4's authoritative booking/inventory workflow before
capacity reduction rules can be enforced across both modules.

### 12.2 FLT-05 implementation status

The flight module now provides:

- `PATCH /api/flights/:flightId`

The endpoint is restricted to an authenticated moderator assigned to the
flight's airline. It supports flight-number changes and complete schedule
changes using departure and arrival airport IATA codes plus local
`YYYY-MM-DDTHH:mm` values. Schedule values are converted to UTC using the
airports' IANA timezones, and the existing future-departure,
arrival-after-departure, different-airport and duplicate-flight rules are
preserved.

Cabin price and configured-capacity updates are provided by the FLT-04 cabin
PATCH endpoint. The service does not yet compare a reduced capacity against
booked or held seats because those authoritative values belong to Member 4's
booking and temporary-hold workflow.

### 12.3 FLT-06 implementation status

The flight module now provides:

- `PATCH /api/flights/:flightId/cancel`

The endpoint requires an authenticated moderator assigned to the operating
airline. It changes a scheduled flight to `cancelled` without deleting the
flight record. Repeated cancellation requests return a conflict response.
Booking cancellation, hold release, refund processing and customer
notifications remain coordinated responsibilities of Members 4 and 5.

### 12.4 FLT-08 implementation status

Extra baggage rules are stored per cabin inside the existing embedded flight
inventory. Each cabin now supports:

- Extra baggage price per bag.
- Maximum extra bags per passenger.
- Maximum weight per extra bag.

The existing cabin currency is used for the extra baggage price. Prices,
quantities and weights are non-negative, and a positive extra-bag quantity
requires a positive weight limit. Member 2 configures these rules; Member 4
must validate passenger selections and calculate booking charges during
booking.

### 12.5 FLT-09 implementation status

Cancellation policy configuration is implemented as a separate one-to-one
policy document for each airline. Each policy contains one or more tiers with
`daysBeforeDeparture` and `refundPercentage`.

The airline module now provides:

- `GET /api/airlines/:id/cancellation-policy`
- `PATCH /api/airlines/:id/cancellation-policy`

Only the assigned moderator can manage a policy. Thresholds must be unique,
days must be non-negative integers, refund percentages must be between 0 and
100, and tiers are stored in descending threshold order. Booking cancellation,
refund calculation, payment refunds and notifications remain outside Member
2's implementation.

### 12.6 FLT-11 search foundation status

The public search endpoint is implemented:

- `GET /api/flights/search`

It validates departure and arrival IATA codes, rejects identical airports,
uses the stored departure-local date, excludes cancelled flights, filters by
optional cabin and configured cabin capacity, and sorts results by departure
time. Results include airline, flight number, local and UTC schedule values,
duration and cabin inventory.

The current Airline schema has no active/inactive status, so existing airline
records are treated as active. The current passenger-capacity check uses
configured cabin capacity only. Booked seats, active holds, hold expiry and
concurrency-safe availability must later come from Member 4's authoritative
booking workflow.

### 12.7 FLT-12 implementation status

The existing search endpoint now accepts one-way and round-trip requests.
Round-trip requests require a return date after the outbound date and return
separate outbound and inbound option arrays. One-way searches retain the
existing array response shape.

Search passenger rules now support adult, child and infant quantities. At
least one adult is required, infant quantity cannot exceed adult quantity, and
the total passenger count is used for configured-capacity filtering. Booking
passenger records, age verification during booking and booking representation
remain Member 4 responsibilities.

### 12.8 FLT-15 implementation status

Search now supports inclusive `minPrice` and `maxPrice` filters, rejects a
minimum greater than the maximum, and supports sorting by price, duration or
departure time in ascending or descending order. Price filtering and sorting
use the lowest matching cabin price as the comparable flight price; the
response exposes that value as `comparablePrice`. This is a per-cabin fare
comparison, not a party-total booking price.

### 12.9 FLT-17 implementation status

The public flight-details endpoint is implemented:

- `GET /api/flights/:flightId`

The response is an explicit public projection containing flight status,
airline identity, flight number, airport reference data, local and UTC
schedule values, duration, cabin pricing/currency, included and extra
baggage rules, cancellation-policy tiers and an availability integration note.
It does not serialize passenger records, booking records, user data, payment
data, password fields or internal Mongoose document fields. Booked-seat and
active-hold counts remain pending Member 4 integration.

### 12.10 FLT-29 report contract status

The protected report contract routes are wired:

- `GET /api/flights/reports/bookings`
- `GET /api/flights/reports/bookings.csv`

Both require the moderator role and an assigned airline. They currently return
`501 Not Implemented` with an explicit integration message because Member 4's
booking module contains no booking, passenger, seat or status schemas yet.
No fabricated empty report is returned. The eventual implementation must query
Member 4's authoritative data and include booking reference, passenger names,
cabin, quantity, booking status and remaining seats while enforcing airline
ownership.

## 13. Change log

--------------------------------------------------------------------- Date                               Change ---------------------------------- ---------------------------------- 2026-11-04                         Initial document created from project/task analysis, supplied requirement material, Member 4 task description and repository screenshots/pasted configuration.

2026-11-06                         Implemented FLT-04 cabin categories and embedded inventory endpoints. Backend build and flight-module lint passed; NestJS mapped all four FLT-04 routes. Booking/hold integration remains pending Member 4.

Pending                            Repository source inspection and schema/API verification.

Pending                            Implementation and test updates. ---------------------------------------------------------------------

------------------------------------------------------------------------

**Maintenance rule:** Update this document after each meaningful design decision, implementation milestone, integration change, and test run. Keep planned behavior separate from verified behavior.

## 14. Follow-up source audit --- Users, Auth and Admin scaffolding

**Inspection date:** 2026-11-04 **Evidence:** Source snippets pasted by the user in the conversation.

### 14.1 Users module

Files identified: - `src/users/users.module.ts` - `src/users/users.controller.ts` - `src/users/users.service.ts`

Observed behavior: - `UsersModule` registers `UsersController` and `UsersService`. - `UsersController` has the `@Controller('users')` route prefix but no route handlers in the supplied code. - `UsersService` is injectable but contains no methods in the supplied code.

Not observed in the supplied snippets: - User Mongoose schema/model registration. - User CRUD or profile logic. - User role fields. - Airline moderator assignment fields or relations.

### 14.2 Authentication module

Files identified: - `src/auth/auth.module.ts` - `src/auth/auth.controller.ts` - `src/auth/auth.service.ts`

Observed behavior: - `AuthModule` registers `AuthController` and `AuthService`. - `AuthController` has the `@Controller('auth')` prefix but no route handlers in the supplied code. - `AuthService` is injectable but contains no methods in the supplied code.

Not observed in the supplied snippets: - Login/register endpoints. - Password hashing or comparison. - JWT issuance or validation. - Passport strategies. - Authentication guards. - Role-based authorization.

The package dependencies seen earlier do not prove these features are implemented.

### 14.3 Admin module

Files identified: - `src/admin/admin.module.ts` - `src/admin/admin.controller.ts` - `src/admin/admin.service.ts`

Observed behavior: - `AdminModule` registers `AdminController` and `AdminService`. - `AdminController` has the `@Controller('admin')` prefix but no route handlers in the supplied code. - `AdminService` is injectable but contains no methods in the supplied code.

Not observed: - Admin airline creation workflow. - Airline moderator account creation. - Moderator-to-airline assignment logic. - Admin authorization.

### 14.4 Consequences for FLT-01

The airline moderator profile-update workflow depends on a trustworthy way to identify the authenticated user and determine their assigned airline. The supplied Users/Auth/Admin snippets do not yet provide that evidence.

Do not assume whether the assignment belongs on the User document, Airline document, or a separate assignment record until the actual data model and project requirements are inspected.

### 14.5 Next inspection tasks

-   [ ] Inspect actual source files to confirm the pasted snippets match
the repository.
-   [ ] Locate the MongoDB connection configuration.
-   [ ] Locate all Mongoose schema definitions and registration
patterns.
-   [ ] Inspect `main.ts` completely for global prefix, pipes,
interceptors and guards.
-   [ ] Inspect `.env.example` without exposing actual secrets.
-   [ ] Search for `User` schema/model and role definitions across
`src`.
-   [ ] Search for JWT strategy, Passport strategy, guards and role
decorators.
-   [ ] Inspect the admin requirements for moderator
creation/assignment.
-   [ ] Inspect common file-upload utilities and GEN-08 implementation.
-   [ ] Agree on the moderator-to-airline relationship before
implementing FLT-01.

### 14.6 Updated implementation status

----------------------------------------------------------------------- Area                                Status ----------------------------------- ----------------------------------- Airlines module                     Basic module/controller/service scaffolding observed

Users module                        Basic module/controller/service scaffolding observed

Auth module                         Basic module/controller/service scaffolding observed

Admin module                        Basic module/controller/service scaffolding observed

User schema and role model          Pending inspection

Authentication/JWT implementation   Pending inspection

Moderator assignment                Pending inspection

Airline schema                      Pending inspection

GEN-08 upload implementation        Pending inspection -----------------------------------------------------------------------

## 15. Application bootstrap, database and shared-module audit

**Inspection date:** 2026-11-04 **Evidence:** `app.module.ts`, `main.ts`, `.env.example`, `common.module.ts`, and VS Code search screenshot supplied by the user.

### 15.1 Application module

The supplied `app.module.ts` imports and registers the feature modules, including `AuthModule`, `UsersModule`, `AdminModule`, `AirlinesModule`, `FlightsModule`, and the booking/payment modules.

The supplied file does not show `MongooseModule.forRoot(...)` or another visible MongoDB connection registration. This is an observation about this file only; the connection could be configured elsewhere and must be searched for before concluding that it is missing.

The file also configures `ObserveModule.forRoot(...)` with literal placeholder values:
- `appKey: 'YOUR_APP_KEY'`
- `appSecret: 'YOUR_APP_SECRET'`

Do not replace these or introduce real credentials as part of Member 2's work without confirming the team's observability configuration and ownership.

### 15.2 Main bootstrap

The supplied `main.ts` creates the Nest application with `NestFactory.create(AppModule, { instrument: ObserveInstrument })` and listens on `process.env.PORT ?? 3000`.

No global route prefix, global validation pipe, global guard, or other request configuration is visible in the supplied snippet. Inspect the complete actual file and team conventions before adding any global configuration; such changes affect every member's modules.

### 15.3 Environment example

The supplied `.env.example` contains:
- `PORT=3000`
- `MONGODB_URI=mongodb_connection_string_here`
- `JWT_SECRET=replace_with_your_secret`
- `JWT_EXPIRES_IN=1h`

This establishes expected configuration variable names in the example file, but does not prove that ConfigModule is loaded, environment variables are validated, MongoDB is connected, or JWT authentication is implemented. Never request or commit actual secrets.

### 15.4 Common module

The supplied `common.module.ts` imports `Module` and declares `@Module({})`. It currently registers no imports, controllers, or providers in the supplied code. Shared utilities may be added there only when their ownership and reuse are clear; airline-specific domain logic should remain in the Airlines module.

### 15.5 Schema search result

The user searched for `@Schema` in VS Code and received "No results found." This means that exact text was not found within the search scope and exclusions currently active in VS Code. It does not prove that the repository has no schemas: schemas may use another declaration style, be excluded from search, or not yet exist.

### 15.6 Next repository searches

Run these searches across the backend, checking that `node_modules` is excluded but `src` is included:

- `MongooseModule.forRoot`
- `MongooseModule.forRootAsync`
- `mongoose.connect`
- `SchemaFactory`
- `new mongoose.Schema`
- `@Prop`
- `InjectModel`
- `ConfigModule.forRoot`
- `JwtModule.register`
- `JwtStrategy`
- `AuthGuard`
- `RolesGuard`
- `UseGuards`
- `ValidationPipe`
- `setGlobalPrefix`
- `FileInterceptor`
- `diskStorage`
- `MulterModule`

Inspect `package.json` and `nest-cli.json` only if needed to clarify build/configuration conventions. Do not change global bootstrap or database setup as part of FLT-01 until the team confirms ownership and existing configuration.

### 15.7 Current conclusions

- MongoDB/Mongoose is an intended technology, based on the dependency and environment configuration already supplied.
- A MongoDB connection is not visible in the supplied `app.module.ts`; location and status remain unverified.
- Global validation and route-prefix configuration are not visible in the supplied `main.ts`.
- `CommonModule` is currently an empty module in the supplied code.
- No schema was found by the user's exact `@Schema` search, but broader searches are required.
- No source code was changed and no runtime/database test was performed during this audit.

## 17. Current FLT-01 verification start

**Inspection date:** 2026-11-06

### 17.1 Repository state

The repository is currently on the `develop` branch. The working tree
contains uncommitted airline, authentication and user changes, generated
build information, a DNS workaround file and documentation changes.
These existing changes are preserved and are not being reset, cleaned or
discarded.

### 17.2 Current configuration confirmed

The actual `backend/src/app.module.ts` currently:

- loads global configuration through `ConfigModule.forRoot`;
- creates the MongoDB connection through `MongooseModule.forRootAsync`;
- reads `MONGODB_URI` through `ConfigService`;
- throws when `MONGODB_URI` is missing; and
- uses a 10-second MongoDB server-selection timeout.

The actual `backend/src/main.ts` currently:

- applies a temporary Google DNS resolver;
- enables cookie parsing;
- applies the `/api` global route prefix; and
- enables whitelist, forbid-non-whitelisted and transform validation.

These observations confirm the current source configuration only. They do
not prove that MongoDB connectivity or live API behavior works.

### 17.3 Verification plan and status

FLT-01 verification is the first active step because the airline profile
and moderator authorization implementation exists but still requires
runtime evidence before it can be marked complete.

| Verification item | Status |
|---|---|
| Current branch and working-tree audit | Tested by inspection |
| FLT-01 source/configuration audit | Tested |
| Backend TypeScript build | Tested — passed on 2026-11-06 from `backend` |
| MongoDB connection | Tested — Mongoose connection succeeded on 2026-11-06 |
| Public airline endpoints | Tested — `GET /api/airlines` returned HTTP 200 and `[]` |
| Admin creation and moderator assignment | Pending protected API test |
| Assigned-moderator ownership checks | Pending protected API test |
| Suspended/deleted-user rejection | Pending protected API test |
| Logo upload and static serving | Pending protected API test |

The backend build passed from the `backend` directory. After exporting
`JwtModule` from `AuthModule`, startup successfully initialized the Mongoose
connection, resolved the authentication guards and registered the airline
routes. The public `GET /api/airlines` request returned HTTP 200 with `[]`,
which is expected because the connected database currently has no airline
records. Protected FLT-01 acceptance tests remain pending.

## 18. Admin authentication test-path audit

**Inspection date:** 2026-11-06

The current `AdminModule` contains only an empty `AdminController` and
`AdminService`; no admin seed or admin-creation endpoint was found.
`POST /api/auth/register` creates users through `UsersService`, and the
`User` schema defaults new accounts to the `traveler` role. `POST
/api/auth/login` verifies credentials and sets the JWT in an HTTP-only
`access_token` cookie.

The FLT-01 airline creation route requires the `admin` role through
`JwtAuthGuard`, `RolesGuard` and the `@Roles(UserRole.ADMIN)` decorator.
Therefore, protected airline tests cannot proceed from public registration
alone. An existing admin account or an approved seed/administration
procedure is required. No code was changed during this audit.
FLT-02 must not start until FLT-01 verification is complete or an explicit
dependency decision is recorded.

## 19. FLT-02 airport reference-data foundation

**Implementation date:** 2026-11-06

The `Airport` schema and `ReferenceDataModule` model registration are now
implemented with the required IATA code, name, city, country and IANA
timezone fields. The read-only service and controller expose:

- `GET /api/reference-data/airports`
- `GET /api/reference-data/airports/:iataCode`

IATA lookup input is normalized to uppercase and must contain exactly three
letters. No airport mutation endpoint exists. The official airport dataset
was not present in the repository, so no records were invented and seed
loading remains pending.

Verification:

| Test | Result |
|---|---|
| Backend build | Passed |
| MongoDB-backed startup | Passed |
| `GET /api/reference-data/airports` | HTTP 200, empty array |
| `GET /api/reference-data/airports/CAI` | HTTP 200, no seeded record |
| `GET /api/reference-data/airports/CA` | HTTP 400 |

FLT-02 is structurally implemented and endpoint-tested, but cannot be
marked fully complete until the official reference dataset is loaded and
verified.

## 20. Planned FLT-03 Flight schema design

The proposed Flight design matches the core official requirements and is
approved for implementation planning:

- `airlineId` reference to the operating Airline.
- normalized `flightNumber`.
- `departureAirportId` and `arrivalAirportId` references to Airport.
- authoritative UTC `departureAtUtc` and `arrivalAtUtc` dates.
- normalized `departureLocalDate` in `YYYY-MM-DD` form for the duplicate
  flight rule.
- `status` supporting at least Scheduled and Cancelled.
- bounded embedded cabin inventory for FLT-04.

The service must interpret local input with each airport's IANA timezone,
reject identical airports, reject past departure and non-positive duration,
and enforce uniqueness for airline + flight number + local departure date.
Duration should be derived rather than stored.

Booked seats, held seats, booking references and passenger data are
intentionally excluded because Member 4 owns the booking and hold
lifecycle. Baggage-policy details remain separate until the exact FLT-08
contract is implemented.

**Status:** Planned design only; no Flight schema code has been written.

## 21. FLT-03 Flight creation implementation

**Implementation date:** 2026-11-06

The Flight schema, creation DTO, service and controller are implemented.
The `POST /api/flights` endpoint requires an authenticated moderator with a
non-null airline assignment. The service:

- validates the airline and both airport references;
- normalizes the flight number;
- converts local departure/arrival values using the airports' IANA
  timezones;
- stores the resulting instants as UTC;
- stores `departureLocalDate` for the duplicate rule;
- rejects identical airports;
- rejects past departure;
- rejects arrival before or equal to departure; and
- maps duplicate-key errors to a conflict response.

The Flight schema intentionally does not contain booked seats, held seats,
passengers or booking references. Those belong to Member 4's booking and
hold lifecycle.

Verification:

| Test | Result |
|---|---|
| Backend build | Passed |
| MongoDB-backed startup | Passed |
| `POST /api/flights` route registration | Passed |
| Unauthenticated `POST /api/flights` | HTTP 401 |
| Airport dependency list | HTTP 200, empty array |

Valid creation, duplicate prevention against real records and real
timezone conversion remain pending because the official airport dataset is
not seeded and no authenticated assigned moderator account is available.

**Status:** Implemented; build passed; partially endpoint-tested; full
acceptance testing pending required data and authentication dependencies.


## 16. Remote User schema review — authentication pull request

**Inspection date:** 2026-11-04  
**Source:** `origin/develop:backend/src/users/schemas/user.schema.ts`, inspected through terminal output and a screenshot of the remaining fields.

### 16.1 Confirmed fields

The visible schema defines:
- `UserRole`: `TRAVELER`, `ADMIN`, `MODERATOR`.
- `UserStatus`: `ACTIVE`, `SUSPENDED`, `DELETED`.
- `passwordHash`: required and configured with `select: false`.
- `role`: string enum using `UserRole`, defaulting to `TRAVELER`.
- `status`: string enum using `UserStatus`, defaulting to `ACTIVE`.
- `termsAccepted`: required boolean, default `false`.
- `termsAcceptedAt`: date, default `null`.
- `failedLoginAttempts`: number, default `0`.
- `lockedUntil`: date, default `null`.

The earlier visible portion also showed `firstName`, `lastName`, and a required unique lowercase trimmed `email`, plus `@Schema({ timestamps: true })`.

### 16.2 Relevance to Member 2

The `MODERATOR` role gives the system a general moderator role category. It does not, by itself, identify which airline a moderator is allowed to manage.

No `airlineId` or other airline assignment field is visible in the supplied schema output/screenshots. Do not add such a field independently yet. Inspect the complete remote schema and coordinate with the authentication/admin owner to determine whether assignment is represented elsewhere or planned as part of moderator administration.

The `status` field is relevant to authorization policy: the team should decide whether suspended/deleted accounts are rejected by a shared guard or service. Member 2 should reuse the agreed shared policy rather than duplicate or alter authentication logic.

The `passwordHash` field is intentionally excluded from ordinary Mongoose query results by `select: false`; authentication code may need an explicit selection when verifying credentials. This is owned by the authentication implementation and should not be changed by Member 2.

Terms acceptance and login-security fields are not part of airline profile management and should remain owned by the authentication/account work.

### 16.3 Remaining verification

- [ ] Inspect the complete remote User schema in one output, including any fields between the previously supplied snippets.
- [ ] Inspect `users.service.ts` to understand model injection and user lookup.
- [ ] Inspect `auth.service.ts` to understand JWT payload and returned user information.
- [ ] Confirm how the moderator-to-airline assignment will be created and stored with the Task 1/admin owner.
- [ ] Confirm shared handling of account status and role authorization.

### 16.4 Status

The remote User schema is partially reviewed. Moderator role and account status fields are confirmed. Airline assignment is not established by the supplied schema excerpt. No application code has been changed or tested.


## 17. Remote UsersService review — authentication pull request

**Inspection date:** 2026-11-04  
**Source:** `origin/develop:backend/src/users/users.service.ts`, including the full terminal output and diff supplied by the user.

### 17.1 Model injection pattern

The service injects the Mongoose User model:

```typescript
@InjectModel(User.name)
private readonly userModel: Model<User>
```

This confirms the project's use of NestJS Mongoose model injection in feature services. Member 2 should follow the same pattern for the Airline model once the Airline schema is defined and registered.

### 17.2 Methods observed

| Method | Observed purpose |
|---|---|
| `findByEmail(email)` | Finds a user by normalized email |
| `findByEmailWithPassword(email)` | Finds a user and explicitly selects `+passwordHash` |
| `findById(id)` | Finds a user by MongoDB ID |
| `createUser(data)` | Creates and saves a user with normalized email and terms fields |
| `recordFailedLogin(...)` | Records failed login attempts and may apply a temporary lock |
| `lockAccount(userId, lockedUntil)` | Sets an account lock expiry |
| `resetFailedLoginAttempts(userId)` | Resets the failed-attempt counter and clears the lock |

### 17.3 Important implementation details

- `findByEmail` normalizes email using `trim().toLowerCase()`.
- `findByEmailWithPassword` uses `.select('+passwordHash')`, consistent with the schema's `select: false` password field.
- `createUser` does not explicitly set `role` or `status` in the shown method; schema defaults therefore apply when no other assignment occurs.
- `recordFailedLogin` defaults to `maxAttempts = 5` and `lockDurationMs = 15 * 60 * 1000`.
- Its update filter requires `UserStatus.ACTIVE` and permits attempts when the account is not currently locked or its lock has expired.
- `lockAccount` and `resetFailedLoginAttempts` are account-security operations and should remain within the authentication/users ownership area.

### 17.4 Implications for Member 2

The remote UsersService demonstrates the project's Mongoose injection convention. The future AirlinesService should use the corresponding registered Airline model through `@InjectModel(Airline.name)`.

Member 2 should not duplicate user lookup, password handling, failed-login tracking, account locking, or authentication behavior.

No airline moderator assignment lookup or assignment operation appears in the supplied UsersService. The assignment design remains unresolved and must be coordinated with the Task 1/admin owner.

### 17.5 Local versus remote state

The user's local `UsersService` was previously shown as an empty scaffold. The remote `origin/develop` version contains the implementation described above. Until the branch is safely updated, do not assume the local working tree contains these methods.

### 17.6 Remaining inspection

- [ ] Inspect remote `auth.service.ts` to understand JWT payload and authentication flow.
- [ ] Inspect remote `app.module.ts` to locate database connection registration.
- [ ] Inspect remote `main.ts` for global prefix and validation setup.
- [ ] Confirm user-to-airline moderator assignment with Task 1/admin owner.
- [ ] Safely integrate remote commits before coding against the updated local source.

### 17.7 Status

Remote UsersService reviewed. No application source code changed and no runtime tests performed.
