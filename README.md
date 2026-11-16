
# Travel Planning and Booking Platform

GIU — Software Project I

## Project Overview

A collaborative travel planning and booking platform developed using NestJS and MongoDB.

## Technology Stack

* Backend: NestJS, TypeScript, Node.js
* Database: MongoDB
* API Documentation: Swagger
* Version Control: Git and GitHub

## Project Structure

```text
travel-planning-platform/
├── backend/       # NestJS backend
├── frontend/      # Frontend application (to be added)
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
npm install
```

### 3. Configure environment variables

Copy `backend/.env.example` to `backend/.env`.

Replace the placeholder values with the development configuration shared securely by the team.

### 4. Run the backend

```bash
npm run start:dev
```

The backend will run on port 3000 by default.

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
- Install dependencies: npm install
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

### Remaining integration work
- Validate provider existence against hotel/airline models.
- Enforce booking and itinerary ownership/provider scope.
- Block account deactivation for upcoming Confirmed bookings.
- Apply deactivated-account content visibility and attribution rules.
- Implement provider deactivation/reactivation and notifications.
- Replace the admin bookings placeholder with real data and filters.
- Connect other modules' administrative actions to audit logging.
- Replace the four-currency allowlist with official reference currencies.
- Implement frontend login redirects and role navigation in Milestone 2.

Audit transaction rollback still requires explicit failure-path verification.
Email-based recovery is optional and is not complete.

## Task 8 integration checkpoint

Existing admin endpoints remain active. Task 8 planning services are retained;
their blocked operations and booking/moderation adapters still need integration.
The pending moderator DTO is separate from the live moderator API contract.

Task 8 offline tests use their dedicated Jest configs under:
- src/reference-data/jest.config.cjs
- src/audit-logs/jest.config.cjs
- src/admin/jest.config.cjs

All 464 selected tests passed. Production startup, live database workflows
and historical audit filtering across both storage formats remain to verify.
Reference-data seeding was not executed during conflict resolution.
