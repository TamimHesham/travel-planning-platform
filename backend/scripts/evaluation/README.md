# Travel platform evaluation • December 15, 2026

Tuesday, 10 am–noon Cairo (08:00–10:00 UTC). Based on TamimHesham/travel-planning-platform develop at 97b5149. Unzip at the project root. Keep accounts.csv private. It contains synthetic credentials for 24 seeded accounts and two live actions. T1–T11 support blog and review volume. Use the same CSV for reset.

## Before writing anything

The attached GIU CSVs are included as official.json. LXR uses the official city ID luxor. Keep this file beside run.cjs.

From backend run npm ci and then node scripts/evaluation/prepare.cjs check to validate the fixture data and local configuration without connecting. Once configured as below, node scripts/evaluation/prepare.cjs seed runs seed, verify and fx in sequence. Use either that command or the separate steps below. Run only once on an empty evaluation database. The application must also use that database.

Run commands from backend with Node 24. Use npm ci first. The check command is offline. It validates document shapes, unique keys and selected workbook invariants. Missing Luxor produces a warning and leaves references unresolved in memory.

    node scripts/evaluation/run.cjs check 2026-12-15

Use backend/.env only for secrets. Follow .env.example. Point MONGODB_URI at a new empty Atlas database named sp1_evaluation on a transaction-capable cluster. Keep existing project data separate. Set PLATFORM_CURRENCY=EGP, STRIPE_SECRET_KEY to a test secret, FXRATES_API_KEY and JWT_SECRET. Use the app's normal frontend configuration. Stop the API and webhook forwarding during seed/reset.

    node scripts/evaluation/run.cjs seed 2026-12-15
    node scripts/evaluation/run.cjs verify
    node scripts/evaluation/run.cjs fx

The default D is 2026-12-15. For another date append YYYY-MM-DD to each command. Seed and reset each request 23 Stripe test intents (22 paid via pm_card_visa, one canceled for FB7) and two full history refunds. The script checks Stripe responses before inserting bookings and payments together. It writes directly to MongoDB and does not exercise the checkout UI. Stripe operations cannot roll back with MongoDB. Inspect the dashboard if interrupted. Run IDs support retries within Stripe's idempotency window. Verify before changing the data. It checks IDs, account passwords, booking states, amounts and Stripe evidence. Separately test the UI, cancellation quotes, availability, media and role access before ticking rows.

## Slot checklist

1. Start Stripe CLI in test mode with stripe listen --forward-to localhost:3000/api/payments/webhook and put its signing secret in backend/.env as STRIPE_WEBHOOK_SECRET. Start the backend with npm run start:dev. From frontend run npm ci, npm run build and npm run start. Save fresh output if evaluating a different revision. Open localhost:3001, localhost:3000/api/docs, Atlas or Compass and the Stripe test dashboard. Adjust ports if configured differently.
2. Use separate browser profiles for U1, A1, M1 and M3. In another profile log in as U2 and leave the tab idle. Right before the inactivity test run node scripts/evaluation/run.cjs inactive to backdate the authenticated activity by 31 minutes. Avoid background requests and a second U2 login until the test.
3. Around 09:58 Cairo run node scripts/evaluation/run.cjs lock for U4. Repeat before ACC-S03 if 15 minutes pass. Immediately before FLT-S08 run node scripts/evaluation/run.cjs hold for a ten-minute U7 seat on F5. Never cancel FB1 or HB2.
4. Run fx again on evaluation day. For FXF stop the API, run node scripts/evaluation/run.cjs fx-stale and start the backend with an empty FXRATES_API_KEY override. This exercises the missing-key fallback using a prior cache key while preserving the provider date. Restore the key, restart and run fx again.
5. State only demonstrated bonuses. Review the saved build report with the team. /itineraries/[id] is dynamic and several dashboards are static. Confirm the actual rendering requirements before marking REN. Bring README, .env.example, AI_PROMPTS.txt, Git history and module/schema walkthroughs.

## Evaluator notes

- F1 NW101 CAI to LXR December 20. F2 NW102 returns December 24. Empty route LHR to CAI December 20. F7 NW107 December 27 leaves London at 10:00 GMT (10:00 UTC) and arrives in Dubai at 21:00 GST (17:00 UTC). F10 and F11 connect Dubai and Cairo December 20 and 23.
- H1 Nile Terrace 1, rooms 101–108. December 20–23 search. Expected U2 refunds at the slot are EGP 500 for FB3 and EGP 450 for HB4. I4 totals EGP 4,500. I5 contains EGP 1,000 plus USD 50.
- Live only. Use NEW-MOD and REGISTER from accounts.csv. AL3 is Delta Horizon, code DH, media/logo.png. H3 is Palm Courtyard, 23 Palm Street, Cairo, Egypt, media/river.jpg. For the six-file upload use valid.jpg, valid.png, river.jpg, sand.jpg, dawn.jpg and moon.jpg.
- Workbook checks cover prepared materials only. No Atlas data, payments or live sessions were verified in the preparation workspace.

## Restore after evaluation

Stop the API and forwarding. Run node scripts/evaluation/run.cjs reset followed by verify and fx. Reset replaces all rows in the managed app collections of the dedicated marked database, including live registrations and other slot changes. This invalidates sessions, creates fresh test payments and restores fixture files. It leaves Stripe history, FX cache and any additional uploaded files intact. Keep unrelated data out of this database.
