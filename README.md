
# Travel Planning and Booking Platform

GIU — Software Project I

## Project Overview

A collaborative travel planning and booking platform developed using NestJS, MongoDB and Next.js.

## Technology Stack

* Backend: NestJS, TypeScript, Node.js
* Frontend: Next.js 16 (App Router), React, Tailwind CSS
* Payments: Stripe (test mode)
* Database: MongoDB
* API Documentation: Swagger
* Version Control: Git and GitHub

## Project Structure

```text
travel-planning-platform/
├── backend/       # NestJS backend
├── frontend/      # Next.js frontend (Milestone 2) — see frontend/README.md
├── docs/          # Project documentation (to be added)
└── README.md
```

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/TamimHesham/travel-planning-platform.git
cd travel-planning-platform
```

### 2. Install backend dependencies

```bash
cd backend
npm ci
```

### 3. Configure environment variables

Copy `backend/.env.example` to `backend/.env`.

Replace the placeholder values with the development configuration shared securely by the team.

### 4. Build and seed the test database

Use a dedicated MongoDB Atlas test database. The backend uses MongoDB
transactions for inventory and moderation. Configure `MONGODB_URI`,
`JWT_SECRET`, `PLATFORM_CURRENCY`, and the setup credentials
`ADMIN_EMAIL` and `ADMIN_PASSWORD` in the development environment.
Use Stripe test-mode credentials in `STRIPE_SECRET_KEY` and
`STRIPE_WEBHOOK_SECRET`, and set `FXRATES_API_KEY` for currency conversion.

```bash
npm run build
npm run seed:reference
npm run seed:airports
CONFIRM_REFERENCE_SEED=YES npm run seed:reference -- --execute
npm run seed:airports -- --execute
npm run seed:admin
```

The first reference and airport commands validate the packaged datasets and
preview their row counts. The execution commands insert missing reference records
and reject conflicting records. The Nest build includes the reference JSON.
Countries and cities retain their official IDs. Supported currencies come from
country records. The platform currency applies to booking prices, payments, and
refunds. FX conversion applies to itinerary budgets.

### 5. Run the backend

```bash
npm run start:dev
```

The backend runs on port 3000 by default. Open Swagger at
`http://localhost:3000/api/docs` or fetch the OpenAPI document at
`http://localhost:3000/api/docs-json`.

### 6. Run the frontend (Milestone 2)

```bash
stripe listen --forward-to localhost:3000/api/payments/webhook   # put the whsec_ in backend/.env
cd frontend
cp .env.example .env.local        # add the pk_test_ publishable key
npm ci
npm run dev                       # http://localhost:3001
```

Full details, environment variables and rendering decisions: [frontend/README.md](frontend/README.md).

### Milestone 1 demonstration

1. Call `POST /api/auth/login` in Swagger, then verify the session with
   `GET /api/auth/me`. The browser sends the HTTP-only session cookies on
   subsequent requests.
2. Test `GET /api/itineraries/public/{id}` as a guest and the owner itinerary
   detail as the itinerary owner. Inspect hotel reservations as an
   administrator and as the assigned hotel moderator.
3. Use `POST /api/reports` to report a post, comment, hotel review, or itinerary.
   Use `GET /api/admin/reports`, then resolve a report with
   `PATCH /api/admin/reports/{reportId}/resolve`. Direct hide and delete use
   `PATCH /api/admin/content/{contentType}/{contentId}`. Verify the change
   in the audit log and check visibility as a guest and as the content author.
4. Create a test booking, accept the provider policies, and create its
   PaymentIntent in Swagger. Complete the payment with Stripe Elements and
   deliver the signed test webhook to the backend. Confirm the booking and
   notification, then demonstrate cancellation and the refund status.
5. Demonstrate per-flight passenger JSON and CSV, itinerary city groups,
   the budget exchange-rate date, and multipart activity image and airline
   logo uploads.

Use `page` to browse 10-item pages on search and listing endpoints. Passenger
CSV exports the full scoped list. Itinerary day budgets reference `dayId`;
itinerary hotel search uses the group’s `firstDayId` and derives its stay dates.

```bash
npm test -- --runInBand
```

Atlas transactions and seeded data, Stripe webhooks and refunds, FXRatesAPI
retrieval and fallback, and the authenticated Swagger walkthrough require the
configured test environment.

## Git Workflow

* `main` — Stable project version.
* `develop` — Integration branch.
* `feature/...` — Individual task branches.

Each team member should:

1. Clone the repository.
2. Switch to `develop`.
3. Create a feature branch for their assigned task.
4. Implement and test their changes.
5. Push their feature branch.
6. Open a pull request targeting `develop`.

**Do not push directly to `main`.**

## Team Collaboration

Each team member is responsible for their assigned task according to the project distribution.

Coordinate changes to shared files, database schemas, and API contracts before merging.

## Security

Never commit `.env` files, API keys, passwords, or database credentials.


## Task 1: Authentication and Accounts

### Run locally
From backend:
- Install dependencies: npm ci
- Configure backend/.env using backend/.env.example.
- Required variables: MONGODB_URI, JWT_SECRET.
- Admin seed additionally requires ADMIN_EMAIL and ADMIN_PASSWORD.
- Seed the administrator: npx ts-node scripts/seed-admin.ts
- Start development server: npm run start:dev
- Build: npm run build

Swagger: http://localhost:3000/api/docs

Log in through POST /api/auth/login. Access and refresh tokens are
httpOnly cookies. Cookies use Secure in production and SameSite=Lax.
GET /api/auth/me returns the current account.

### Moderator contract
New moderator roles:
- hotel_moderator
- airline_moderator

POST /api/admin/moderators requires firstName, lastName, email, role,
assignedProviderId and temporaryPassword.
Temporary passwords require at least 8 characters, one letter and one digit.
Moderators must change their temporary password before accessing protected
features. /api/auth/me remains accessible during this step.

JwtAuthGuard supplies:
- request.user.userId
- request.user.role
- request.user.assignedProviderId
- request.user.mustChangePassword

Feature modules must enforce ownership and provider scope themselves.
The legacy moderator role remains for compatibility; existing accounts
require explicit provider-type classification before using the new roles.

### Verification
Manual API checks passed for:
- Registration and login
- Password changes invalidating old refresh tokens
- Suspension/reactivation invalidating old refresh tokens
- Admin password reset and forced password change
- Current-user access during mandatory password change
- Suspension, reactivation and password-reset audit records
- Hotel moderator creation, assignment and temporary-password flow

### Verification notes

Run the full backend suite and the live demonstration before release.
Email-based account recovery is deferred.
