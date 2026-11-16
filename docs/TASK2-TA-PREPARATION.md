# TASK 2 --- TA Preparation

## Member 2: Airlines, Flights & Inventory

**Project:** Software Project I --- Travel Planning and Booking Platform **Preparation status:** Initial study guide; answers must be updated to match the final code. **Last updated:** 2026-11-04

------------------------------------------------------------------------

## How to use this document

This file prepares Member 2 to explain the implementation to a teaching assistant.

Important: - The answers below explain the requirements and intended design, not code that has already been verified. - Replace generic answers with the actual schema names, fields, service methods, DTOs, guards and test results after repository inspection. - Never claim a feature works unless it has been implemented and tested. - Be ready to open the relevant source file and explain the actual code.

## 1. Project scope and ownership

### Q1. What is your responsibility in the project?

**Answer:** I am Member 2, responsible for Airlines, Flights & Inventory. My task includes airline, airport, flight, cabin inventory and airline policy schemas; airline moderator management; flight creation and updates; one-way and round-trip search; filters and sorting; flight details; flight cancellation; availability; and moderator booking/passenger reports. I also coordinate inventory operations with Member 4.

### Q2. What is the difference between your work and Member 4's work?

**Answer:** I manage the flight domain and define the flight's cabin capacity, prices and airline policies. Member 4 manages bookings, passengers, temporary holds, hold expiry, concurrency protection and booking cancellation. We share an agreed inventory contract so that both modules use one authoritative availability state.

### Q3. Why should Member 2 not implement temporary holds independently?

**Answer:** Temporary holds and concurrency protection are explicitly part of Member 4's booking responsibility. Implementing a second hold system could create inconsistent seat counts and double-booking bugs. My flight/search functionality must consume the authoritative inventory state maintained through the agreed integration.

### Q4. Which requirements belong primarily to you?

**Answer:** The primary requirement IDs identified for my task are FLT-01, FLT-02, FLT-03, FLT-04, FLT-05, FLT-06, FLT-08, FLT-09, FLT-11, FLT-12, FLT-15, FLT-17 and FLT-29. I should be able to explain the acceptance criteria for each from the official workbook.

## 2. Architecture and technology

### Q5. What backend framework does the project use?

**Answer:** The supplied repository structure and package configuration show a NestJS backend written in TypeScript. The backend is organized into feature modules such as airlines, flights, flight-bookings, reference-data, auth and users.

### Q6. Why is the project divided into modules?

**Answer:** Feature modules separate responsibilities and make the backend easier to maintain. The airlines module handles airline-related functionality, the flights module handles flight functionality, and the flight-bookings module belongs to Member 4's booking workflow. Modules can share services through explicit dependencies rather than duplicating logic.

### Q7. What is a NestJS module?

**Answer:** A NestJS module groups related controllers, providers and imports. It defines which functionality belongs together and which providers are available to other modules.

### Q8. What is the role of a controller?

**Answer:** A controller receives HTTP requests, applies route-level concerns such as guards and DTO validation, calls the appropriate service and returns the response. Business rules should primarily be implemented in services rather than placed directly in controllers.

### Q9. What is the role of a service?

**Answer:** A service contains application/business logic, such as creating a flight, checking ownership, validating a schedule or coordinating flight cancellation.

### Q10. What is a DTO?

**Answer:** A Data Transfer Object defines and validates the shape of incoming or outgoing data. In this project, class-validator and class-transformer are installed, but the actual DTO implementation must be confirmed in the source code.

## 3. Database and schema design

### Q11. Which schemas are you responsible for?

**Answer:** Airline, Airport, Flight, Cabin Inventory and Airline Policy. The exact collection structure and field definitions must follow the official requirements and the existing repository conventions.

### Q12. What is the difference between an Airline and a Flight?

**Answer:** An Airline represents the company operating flights. A Flight represents one scheduled journey operated by an airline, with departure and arrival airports, times, status and cabin inventory.

### Q13. What is the difference between an Airport and a Flight?

**Answer:** An Airport is reusable reference data. A Flight references one departure airport and one arrival airport. Airport information should not be duplicated as arbitrary user-entered strings in each flight.

### Q14. What is cabin inventory?

**Answer:** Cabin inventory describes the capacity and commercial details of a cabin category on a particular flight, such as category, total seats, price and baggage allowance. Availability must also account for seats already booked and seats temporarily held.

### Q15. Should cabin inventory be embedded in Flight or stored in a separate collection?

**Answer:** That is an architectural decision that must be made after inspecting the existing code and coordinating with Member 4. Embedding can keep bounded flight-owned cabin data together. A separate collection may be appropriate if inventory is independently updated or needs its own atomic operations. We must choose one design and ensure Member 4 uses the same authoritative model.

### Q16. What is a database index?

**Answer:** An index helps MongoDB find documents efficiently and can enforce uniqueness. For example, a compound unique index may be needed for the specified airline, flight number and departure-date combination. The exact index must match the requirement's uniqueness scope.

### Q17. Why should existing bookings preserve their original price?

**Answer:** A moderator may change the current cabin price for future customers. Existing bookings represent an earlier agreement and should not silently change when the current flight price changes. Member 4's booking record should preserve the price used at booking time.

## 4. Flight creation and schedule

### Q18. What validations are needed when creating a flight?

**Answer:** Validate that the airline and airports exist, departure and arrival airports differ, arrival occurs after departure as an actual time instant, departure is not in the past, and the flight number satisfies the required uniqueness rule.

### Q19. Why do we need airport time zones?

**Answer:** Departure and arrival times are local to different airports. Cairo local time and London local time cannot be compared as if they were in the same time zone. Each local time must be interpreted using its airport's IANA time zone and converted to a comparable instant, normally UTC.

### Q20. What is UTC?

**Answer:** UTC is a common time standard. Storing flight instants in UTC makes comparison and ordering across different time zones reliable. The application can convert the stored instant into the airport's local time for display.

### Q21. What happens if a flight's schedule changes after customers have booked it?

**Answer:** The update must follow the project's restrictions and notification requirements. Existing bookings must not be silently rewritten as if customers had booked the new schedule. The flight module coordinates the change and required notifications with the relevant modules.

## 5. Cabin inventory and concurrency

### Q22. How do you calculate available seats?

**Answer:** The conceptual formula is:

`Available seats = Total capacity - Booked seats - Active held seats`

The actual values must come from the authoritative inventory/booking implementation shared with Member 4.

### Q23. What is a temporary hold?

**Answer:** A temporary hold reserves seats for a limited period while a customer proceeds through the booking/payment process. Member 4 owns its creation, expiry and concurrency protection.

### Q24. What is a race condition in booking?

**Answer:** A race condition can occur when two requests read the same remaining seat count at nearly the same time and both attempt to reserve the final seat. Without an atomic/concurrency-safe operation, both requests could succeed even though only one seat exists.

### Q25. How is double booking prevented?

**Answer:** Member 4 owns the concurrency-safe reservation operation. It must use an atomic database update or an appropriate transaction/locking strategy so that competing requests cannot reserve more seats than the remaining capacity. Member 2 must consume the resulting authoritative availability rather than maintain a separate counter.

### Q26. Can a moderator reduce cabin capacity at any time?

**Answer:** No. Capacity must not be reduced below the seats already booked plus seats currently held, according to the agreed inventory state and the official requirement.

### Q27. What happens when a hold expires?

**Answer:** Member 4 owns hold expiry and releasing the held capacity. Once expired, the seat should no longer count as actively held. Search availability must reflect the updated authoritative state.

## 6. Flight search

### Q28. What information does flight search need?

**Answer:** The search uses departure airport, arrival airport, travel date and passenger quantities, with cabin selection/filtering where required. It returns matching flights that satisfy schedule, airline status and inventory availability rules.

### Q29. What is the difference between one-way and round-trip search?

**Answer:** One-way search finds flights for a single journey. Round-trip search finds outbound and return options. The project describes a round-trip booking as one booking containing two flight segments, but Member 4 owns the booking representation and creation workflow.

### Q30. How are passenger types handled?

**Answer:** The project requirements distinguish adults, children and infants and define age/fare/seat rules. Search-side quantities must be validated consistently with the workbook. Member 4 validates and stores the actual passenger records during booking.

### Q31. What happens if there are no matching flights?

**Answer:** The endpoint should return the specified empty/no-results behavior, and the user-facing application should display the required no-flights-found state.

### Q32. Which sorting options are required?

**Answer:** The analyzed requirements identify sorting by price, duration and departure time. The exact default order and parameter names must match the official workbook and implemented API contract.

### Q33. Are minimum and maximum price filters inclusive?

**Answer:** The requirements analysis identifies inclusive boundaries. The implementation should include flights whose compared price equals the minimum or maximum, and reject a minimum greater than the maximum.

### Q34. What price should be used for filtering?

**Answer:** This must be confirmed from the official acceptance criteria: it may be a cabin fare or a calculated party fare. I should explain the exact price basis used by the final implementation, not guess.

## 7. Policies and cancellation

### Q35. What is the difference between baggage allowance and extra baggage rules?

**Answer:** Baggage allowance defines what is included in the cabin fare. Extra baggage rules define the price and permitted quantity of additional bags. Member 2 configures the airline rules; Member 4 collects/applies the passenger's selection during booking.

### Q36. How does the cancellation policy work?

**Answer:** The airline defines cancellation tiers based on the number of days before departure and a refund percentage. The booking/refund workflow must select the applicable tier according to the exact rule in the requirements.

### Q37. Who cancels a flight and who cancels a booking?

**Answer:** Member 2 owns flight-level cancellation. Member 4 owns cancellation of an individual customer's booking. Cancelling a whole flight requires coordination with Member 4 for affected bookings/holds and Member 5 for refunds.

### Q38. Why is flight cancellation a cross-module operation?

**Answer:** Cancelling a flight affects more than its status. It can affect search visibility, confirmed bookings, pending holds, refunds, notifications and audit records. Each module should handle its own responsibility through an agreed workflow.

## 8. Authorization and reports

### Q39. How do you ensure an airline moderator manages only their airline?

**Answer:** The backend must identify the authenticated moderator and verify their assigned airline for every protected operation. It is not enough to hide other airlines in the frontend. The exact guard, decorator and assignment field must be explained from the actual code.

### Q40. Why is checking only the flight ID insufficient?

**Answer:** A user could guess or obtain another airline's flight ID. The service must also verify that the flight belongs to the airline assigned to the authenticated moderator.

### Q41. Who owns passenger data?

**Answer:** Member 4 owns passenger and booking schemas. Member 2's moderator report endpoint retrieves the required information through the agreed service/interface and must enforce airline ownership.

### Q42. Why export a CSV passenger report?

**Answer:** The requirement provides a moderator reporting/export capability. CSV is a practical tabular format that can be opened by spreadsheet applications. The actual required columns and export behavior must match the acceptance criteria.

## 9. Testing and debugging

### Q43. What is the difference between unit and end-to-end testing?

**Answer:** Unit tests check a small component, such as a service method, in isolation or with mocked dependencies. End-to-end tests exercise an application flow through HTTP endpoints and the configured test environment.

### Q44. How would you test moderator authorization?

**Answer:** Test an authorized moderator accessing their own airline, then attempt to access and modify another airline's flight. The second operation must be rejected. Also test unauthenticated and wrong-role users.

### Q45. How would you test flight search availability?

**Answer:** Set up a flight/cabin with known capacity, booked seats and active holds. Search with passenger quantities that fit the remaining capacity and quantities that exceed it. Confirm the results match the authoritative availability state.

### Q46. How would you test the last-seat concurrency case?

**Answer:** This belongs primarily to Member 4's booking tests. Send competing reservation requests for the final available seat and verify that no more than one succeeds. Also verify that failed/expired holds release capacity correctly.

### Q47. What should you do when a test fails?

**Answer:** Reproduce the failure, inspect the failing assertion and error, identify whether the problem is in validation, service logic, database state, authorization or integration, fix the responsible layer, and rerun the relevant tests plus regression tests. Record the actual result.

## 10. Questions about the actual implementation --- fill in after code audit

These must be answered from the final source code:

1.  What is the exact path and class name of the Airline schema?
2.  What fields and validators does the Airline schema contain?
3.  Where is the Airport schema defined?
4.  How is the airport dataset seeded?
5.  What is the exact Flight schema structure?
6.  Is cabin inventory embedded or stored separately? Why?
7.  What are the exact cabin category enum values?
8.  Which compound indexes are defined?
9.  Which controller handles airline routes?
10. Which controller handles flight routes?
11. Which service creates flights?
12. Which method checks moderator ownership?
13. Which guard/decorator identifies the airline moderator?
14. How are local airport times converted and stored?
15. How is available seat count obtained?
16. What service/interface does Member 2 use to communicate with Member
4?
17. How does flight cancellation coordinate bookings and refunds?
18. What DTO validates flight creation?
19. What tests cover invalid schedules?
20. What tests cover cross-airline access?
21. What is the exact CSV report format?
22. Which Swagger decorators document the endpoints?
23. What error/status codes are returned for invalid operations?
24. Which test commands were actually run, and what were their results?

Fill these answers only after inspecting and testing the corresponding implementation.

## 11. Final TA preparation checklist

-   [ ] Explain all 13 primary requirement IDs.
-   [ ] Explain the difference between Member 2 and Member 4.
-   [ ] Draw the five-schema relationship model.
-   [ ] Explain why airport time zones matter.
-   [ ] Explain the flight status lifecycle.
-   [ ] Explain cabin capacity and availability.
-   [ ] Explain how the booking module prevents double booking.
-   [ ] Explain how flight cancellation affects bookings and refunds.
-   [ ] Demonstrate airline moderator authorization.
-   [ ] Demonstrate one-way and round-trip search.
-   [ ] Demonstrate filters and sorting.
-   [ ] Demonstrate flight details.
-   [ ] Demonstrate booking/passenger reports.
-   [ ] Explain the important DTOs, services and controllers.
-   [ ] Run the tests and understand their results.
-   [ ] Be able to locate and explain every important method in the
source code.

------------------------------------------------------------------------

**Maintenance rule:** After each implementation milestone, replace generic answers with exact file names, actual code behavior, test evidence and decisions made by the team. The final document must describe the submitted implementation accurately.

## 12. Additional TA questions --- Users, Auth and Admin architecture

### Q48. Are Users, Auth and Admin implemented in the inspected code?

**Answer:** The supplied snippets show only basic NestJS module/controller/service scaffolding. The module files register controllers and providers, but the supplied controllers and services contain no business logic. I must inspect the actual repository before making a broader claim about the entire backend.

### Q49. Does installing Passport and JWT packages mean authentication is implemented?

**Answer:** No. Dependencies only make packages available. We must inspect the actual strategy, module configuration, token issuance/validation and guards to establish whether authentication works.

### Q50. Why can't we implement moderator ownership yet?

**Answer:** The supplied User, Auth and Admin snippets do not show a user schema, role model, authentication identity or moderator-to-airline assignment. We need to inspect those parts and the official assignment requirement before choosing how ownership is represented.

### Q51. Where should the moderator's airline assignment be stored?

**Answer:** This is not decided yet. It could be represented on the user, airline or through a separate assignment model depending on the existing architecture and official requirements. We should not invent a relationship before inspecting the actual models and team conventions.

### Q52. What did you confirm about the Admin module?

**Answer:** The supplied AdminModule registers an AdminController and AdminService. The supplied controller has an `admin` route prefix but no handlers, and the service has no methods. Therefore, an admin airline-creation workflow was not demonstrated by the supplied code.

### Q53. What is the next step before coding FLT-01?

**Answer:** Inspect the MongoDB connection, existing schema conventions, user model, authentication strategy and guards, admin assignment requirements, and image-upload implementation required by GEN-08. Then finalize the schema and endpoint design.

## 13. Additional TA questions — application setup and database investigation

### Q54. Does the supplied app.module.ts prove that MongoDB is connected?

**Answer:** No. It registers the feature modules, but the supplied file does not visibly show `MongooseModule.forRoot(...)`. The connection may be configured elsewhere, so I must search the backend before concluding it is missing.

### Q55. What does MONGODB_URI in .env.example prove?

**Answer:** It shows that the project expects a MongoDB connection string variable. It does not prove that the application loads the variable or establishes a database connection.

### Q56. Why should we not immediately add MongooseModule.forRoot to AppModule?

**Answer:** Database setup is shared infrastructure that affects every module and team member. We must first search for an existing connection and confirm who owns the global configuration, to avoid duplicate connections or conflicting changes.

### Q57. What does main.ts currently configure in the supplied code?

**Answer:** It creates the Nest application using AppModule and ObserveInstrument, then listens on the configured PORT or 3000. The supplied snippet does not show a global prefix or global validation pipe.

### Q58. Does the empty CommonModule mean we should put all shared code there?

**Answer:** No. Shared reusable utilities may belong there, but airline-specific domain rules belong in AirlinesModule. We should avoid turning CommonModule into a place for unrelated business logic.

### Q59. Does no result for @Schema prove there are no Mongoose schemas?

**Answer:** No. It only proves that the exact search term was not found within the active VS Code search scope and exclusions. The code could use another schema style or be outside the searched scope.

### Q60. Which searches help locate the existing database and schema setup?

**Answer:** Search for `MongooseModule.forRoot`, `MongooseModule.forRootAsync`, `mongoose.connect`, `SchemaFactory`, `new mongoose.Schema`, `@Prop`, and `InjectModel`. Also inspect configuration loading and existing model registration.

### Q75. Why is FLT-01 the first verification step?

**Answer:** FLT-01 is already partially implemented, but its MongoDB connection and live API permissions have not yet been verified. We must confirm that the existing airline and moderator functionality works before building FLT-02 and depending on it in later flight features.

### Q76. What did the current repository audit confirm?

**Answer:** The repository is on the `develop` branch and contains uncommitted airline, authentication and user changes. The current AppModule configures MongoDB through `MongooseModule.forRootAsync` and `MONGODB_URI`. The current `main.ts` configures cookies, the `/api` prefix, strict validation and a temporary DNS workaround. These are observations of the current files, not proof that the database or API works at runtime.

### Q77. Why must unrelated working-tree changes be preserved?

**Answer:** The working tree contains existing teammate or earlier implementation changes. Resetting, cleaning or overwriting them could destroy work outside the current verification step. Only files directly required by the agreed FLT-01 task may be changed.

### Q78. What is the next verification action?

**Answer:** Run the backend build, then test the FLT-01 endpoints and authorization behavior against the actual configured MongoDB connection. A successful build proves TypeScript compilation, but it does not prove database connectivity, cookie authentication, role checks or moderator ownership.

### Q79. What was the result of the first FLT-01 verification command?

**Answer:** The first command was corrected to run from the `backend` directory, where `package.json` exists. `npm run build` then completed successfully on 2026-11-06. This proves that the current NestJS and TypeScript source compiles, but it does not prove MongoDB connectivity or live API behavior.

### Q80. What happened when the backend was started?

**Answer:** After MongoDB access was granted, NestJS reached the Atlas cluster but authentication failed with `bad auth: Authentication failed`. This means the network path is working, but the local connection string's database username, password, authentication database or permissions need to be corrected. The temporary server was stopped, and no credentials or source code were changed automatically.

### Q81. What did the repeated MongoDB verification show?

**Answer:** The backend was started again after the user reported MongoDB access. It still reached Atlas and failed with `bad auth: Authentication failed`. The application is therefore not connected yet, and FLT-01 API tests remain blocked until the local `MONGODB_URI` uses valid Atlas database-user credentials and permissions.

### Q82. What happened after the local configuration was updated again?

**Answer:** The backend was retried on 2026-11-06, but Atlas still returned `bad auth: Authentication failed`. Atlas is reachable, yet the database credentials or permissions remain invalid for this application. The temporary process was stopped without displaying or changing environment values.

### Q83. What was the result of the latest connection check?

**Answer:** The backend was started again using the current local configuration. NestJS initialized and reached Atlas, but authentication failed again with `bad auth: Authentication failed`. The database is still not connected from the application's perspective, so FLT-01 API testing remains blocked.

### Q84. Is the MongoDB connection working now?

**Answer:** No. The latest backend startup still reached Atlas but failed with `bad auth: authentication failed`. The application must authenticate successfully before any FLT-01 API endpoint can be tested.

### Q85. What did the most recent check reveal?

**Answer:** The latest startup did not reach the authentication stage. Mongoose reported `MongoParseError: Invalid connection string`, which means the current `MONGODB_URI` is not valid MongoDB URI syntax. The temporary server was stopped, and no environment value was displayed or changed.

### Q86. What did the latest URI check report?

**Answer:** Mongoose rejected the URI before authentication because its scheme was invalid. The exact error stated that the connection string must start with `mongodb://` or `mongodb+srv://`. The backend is not connected yet.

### Q87. What happened after the MongoDB URI was corrected?

**Answer:** MongoDB authentication and the Mongoose core connection succeeded. Startup then failed because NestJS could not resolve `JwtService` while creating `JwtAuthGuard` inside `AirlinesModule`. This is now a module-wiring issue in the application, not a database-connectivity issue.

### Q88. What was verified after fixing the module wiring?

**Answer:** Exporting `JwtModule` from `AuthModule` allowed `JwtAuthGuard` to receive `JwtService`. The backend build passed, MongoDB connected, NestJS started successfully, and `GET /api/airlines` returned HTTP 200 with an empty array. Protected FLT-01 tests are still pending.

### Q89. Is there currently an admin seed or admin-creation endpoint?

**Answer:** No admin seed or admin-management endpoint was found. `AdminModule` contains only an empty controller and service. Public registration creates users with the default `traveler` role, so an existing admin account or an approved seeding procedure is required before testing admin-only airline creation.

### Q90. What authentication behavior was confirmed by inspection?

**Answer:** Registration validates the required account fields and creates a user with the schema's default role. Login checks the stored password and account status, generates a JWT, and places it in an HTTP-only `access_token` cookie. The airline creation route requires the `admin` role through the existing guards.

### Q91. What has been implemented for FLT-02?

**Answer:** The Airport schema and Mongoose registration are implemented with IATA code, airport name, city, country and IANA timezone fields. The read-only endpoints `GET /api/reference-data/airports` and `GET /api/reference-data/airports/:iataCode` are available. The list returned HTTP 200 with an empty array, and an invalid two-letter code returned HTTP 400. Official dataset seeding is still pending.

### Q92. Does the proposed Flight schema match the requirements?

**Answer:** Yes, the core design matches FLT-03 and supports later flight requirements. It should reference an airline and two airports, store departure and arrival as UTC dates, retain a normalized local departure date for duplicate prevention, include a Scheduled/Cancelled status, and contain bounded cabin inventory. Local input must be converted using the airports' IANA timezones. Booked seats, held seats and booking references must not be added because Member 4 owns that lifecycle.

### Q93. What has been implemented for FLT-03?

**Answer:** The Flight schema, creation DTO, service and controller are implemented. `POST /api/flights` requires an authenticated moderator assigned to an airline. The service validates airline and airport references, converts local airport times to UTC using IANA timezones, rejects identical airports, past departure, invalid schedules and duplicate airline/flight-number/local-date combinations. The backend build and startup passed, and unauthenticated creation returned HTTP 401.

### Q94. Why is FLT-03 not fully acceptance-tested yet?

**Answer:** The official airport dataset has not been seeded, so there are no real airport records for a successful creation test. Also, no authenticated assigned moderator account is currently available. The implementation is present and partially tested, but valid creation and duplicate behavior require those dependencies.

### Q95. What has been implemented for FLT-04?

**Answer:** The existing Flight schema now stores an embedded `cabins` array
with controlled Economy, Premium Economy, Business and First categories. Each
cabin stores total seats, price, currency and free baggage allowance. Protected
moderator endpoints support listing, adding, updating and removing cabin
inventory. Duplicate categories are rejected, input values are validated, and
the moderator must be assigned to the airline that operates the flight.

### Q96. Which inventory behavior is intentionally outside the FLT-04 change?

**Answer:** Booked seats, temporary holds, hold expiry, passenger assignment
and concurrency protection remain Member 4's responsibility. The current
capacity field represents configured total capacity; final available-seat
calculation and protection against reducing capacity below booked or held seats
must use Member 4's authoritative inventory state.

### Q97. What verification has been completed for FLT-04?

**Answer:** The backend TypeScript build passed with `npm run build`, and the
flight source passed the configured lint command with `npm run lint --
src/flights`. NestJS initialized the Flight module and mapped all four FLT-04
routes. Full authenticated endpoint acceptance testing still requires seeded
airports, a real flight record and an authenticated assigned moderator. A
second startup attempt could not bind port 3000 because another backend
process was already using it.

### Q98. What has been added for FLT-05?

**Answer:** A protected `PATCH /api/flights/:flightId` endpoint was added for
flight-number and schedule updates. Complete schedule updates require both
airport codes and both local date-times. The service resolves the airports,
converts local times to UTC, rejects invalid or past schedules, rejects equal
airports, and preserves duplicate flight detection. Cabin price and configured
capacity updates remain available through the FLT-04 cabin endpoint.

### Q99. Why is booked/held capacity validation not implemented yet?

**Answer:** Member 4 owns bookings, temporary holds, expiry and concurrency
protection. Member 2's configured capacity must not be reduced below booked or
held seats, but enforcing that rule requires Member 4's authoritative
inventory state. The current endpoint therefore updates configured cabin data
without inventing competing booking counters.

### Q101. What has been implemented for FLT-08?

**Answer:** Extra baggage rules are now configured per cabin in the embedded
flight inventory. A cabin stores the extra-bag price, the maximum number of
extra bags per passenger and the maximum weight per extra bag. Price, quantity
and weight validation is applied, and a positive extra-bag quantity requires a
positive weight limit. Member 4 will apply these rules to passenger selections
and booking totals.

### Q102. What has been implemented for FLT-09?

**Answer:** Cancellation policy configuration is stored in a separate
one-to-one policy document for each airline. Each policy contains tiers with
days-before-departure thresholds and refund percentages. The protected
`GET /api/airlines/:id/cancellation-policy` and
`PATCH /api/airlines/:id/cancellation-policy` endpoints enforce assigned
moderator ownership. Thresholds are unique, days are non-negative integers,
refund percentages are between 0 and 100, and tiers are stored in descending
threshold order. Booking cancellation and refund execution remain outside
Member 2's scope.

### Q103. What has been implemented for FLT-11?

**Answer:** The public `GET /api/flights/search` endpoint validates both
airport codes and the departure date, rejects identical airports, filters
scheduled flights by departure airport, arrival airport, departure-local date,
optional cabin and configured capacity, and sorts results by departure time.
It returns airline, flight number, local and UTC times, duration and cabin
data. Booked seats and active holds are not invented in this module; final
availability must later come from Member 4's authoritative booking workflow.

### Q104. What has been implemented for FLT-12?

**Answer:** The existing search endpoint now supports `one_way` and
`round_trip` requests. Round trips require a return date after the outbound
date and return separate outbound and inbound option arrays. Search accepts
adult, child and infant quantities, requires at least one adult, rejects infant
counts greater than adult counts, and uses the total passenger count for
configured-capacity filtering. Booking-side passenger records and age
verification remain Member 4 responsibilities.

### Q105. What has been implemented for FLT-15?

**Answer:** Search now accepts inclusive minimum and maximum price filters and
rejects a minimum greater than the maximum. It supports sorting by price,
duration or departure time in ascending or descending order. The comparable
price is the lowest matching cabin fare, not a total party booking price, and
is returned as `comparablePrice`. Booking totals remain outside Member 2's
search module.

### Q106. What has been implemented for FLT-17?

**Answer:** The public `GET /api/flights/:flightId` endpoint returns an
explicitly selected flight-details projection: airline, flight number,
airports, local and UTC times, duration, cabin prices, currencies, baggage
rules and cancellation-policy tiers. It does not expose passengers, bookings,
users, payments, passwords or internal document fields. Booked and held seat
counts remain pending Member 4 integration.

### Q107. What has been done for FLT-29?

**Answer:** The protected report contract routes
`GET /api/flights/reports/bookings` and
`GET /api/flights/reports/bookings.csv` are wired with moderator-role and
assigned-airline checks. They explicitly return `501 Not Implemented` because
Member 4's current booking module has no booking, passenger, seat or status
schemas to query. This avoids returning a misleading empty report. The final
report will be completed after Member 4 provides the authoritative data
contract.

### Q100. What has been implemented for FLT-06?

**Answer:** A protected `PATCH /api/flights/:flightId/cancel` endpoint was
added. It verifies moderator airline ownership, changes a scheduled flight to
`cancelled` without deleting the record, and returns a conflict error when a
flight is already cancelled. Booking cancellation, temporary-hold release,
refunds and notifications remain cross-module responsibilities.


## 14. Additional TA questions — remote User schema

### Q61. Which user roles are defined in the inspected schema?

**Answer:** The schema defines `TRAVELER`, `ADMIN`, and `MODERATOR`.

### Q62. Does the MODERATOR role identify which airline the user manages?

**Answer:** No. The role identifies the user's general role category. The supplied schema excerpt does not show an airline assignment. The assignment mechanism must be confirmed elsewhere in the project or with the authentication/admin owner.

### Q63. What does `select: false` mean on passwordHash?

**Answer:** Mongoose excludes the password hash from normal query results by default. Authentication code that needs to verify a password must deliberately select the field where appropriate.

### Q64. What is the purpose of UserStatus?

**Answer:** It distinguishes `ACTIVE`, `SUSPENDED`, and `DELETED` accounts. The shared authorization policy should determine which statuses can access protected operations.

### Q65. Why shouldn't Member 2 independently add airlineId to User?

**Answer:** The user model and moderator assignment are shared architecture. Adding a field without coordination could conflict with the Task 1/admin implementation or an assignment mechanism stored elsewhere. We must inspect the complete schema and agree on the relationship with the responsible teammate.

### Q66. Which fields are authentication/account concerns rather than airline-profile concerns?

**Answer:** `passwordHash`, `failedLoginAttempts`, `lockedUntil`, `termsAccepted`, and `termsAcceptedAt` belong to authentication/account management. Member 2 should reuse these mechanisms and avoid modifying them.



## 15. Additional TA questions — UsersService implementation

### Q67. How does UsersService access MongoDB?

**Answer:** It uses NestJS Mongoose dependency injection with `@InjectModel(User.name)` to receive the User model.

### Q68. Why does findByEmailWithPassword use `.select('+passwordHash')`?

**Answer:** The User schema marks `passwordHash` as `select: false`, so the service explicitly selects it for authentication logic that needs to verify a password.

### Q69. What user operations are implemented in the remote UsersService?

**Answer:** It implements lookup by email, lookup by email including the password hash, lookup by ID, user creation, failed-login recording, account locking, and failed-login reset.

### Q70. What are the default failed-login lock settings?

**Answer:** The method defaults to five failed attempts and a 15-minute lock duration.

### Q71. Should Member 2 implement password or failed-login handling?

**Answer:** No. Those are authentication/account responsibilities already implemented in the team's UsersService. Member 2 should reuse the shared authentication and authorization mechanisms.

### Q72. What Mongoose pattern can Member 2 reuse?

**Answer:** Inject the registered domain model into its service using `@InjectModel(ModelClass.name)` and use the injected Mongoose model for database operations. For airlines, this would be the Airline model after its schema is registered.

### Q73. Does the supplied UsersService assign moderators to airlines?

**Answer:** No assignment method is visible in the supplied remote service. The moderator-to-airline relationship still needs to be agreed with the Task 1/admin owner.

### Q74. Why did the local UsersService appear empty?

**Answer:** The local branch was two commits behind `origin/develop`. The remote branch contained the new implementation, while the local file still contained the original scaffold. The remote file was inspected without changing the local branch.
