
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

