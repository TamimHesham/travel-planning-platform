# roam. — frontend (Milestone 2)

Next.js 16 (App Router) + TypeScript + Tailwind CSS v4. It talks to the NestJS backend in `../backend`.

## Run it

```bash
# 1. backend (another terminal)
cd backend && npm ci && npm run build && npm run start:dev      # http://localhost:3000

# 2. Stripe webhooks (another terminal) — payments are only confirmed by the webhook
stripe login
stripe listen --forward-to localhost:3000/api/payments/webhook
#   copy the printed whsec_… into backend/.env as STRIPE_WEBHOOK_SECRET, then restart the backend

# 3. frontend
cd frontend
cp .env.example .env.local      # then set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (pk_test_…)
npm ci
npm run dev                     # http://localhost:3001
```

Production check: `npm run build && npm start`. Lint: `npm run lint`.

| Variable | Purpose |
|---|---|
| `API_URL` | Where the backend runs. Used by server components and by the `/api/*` rewrite. |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe **test** publishable key (`pk_test_…`), from the same account as the backend's `sk_test_…`. |
| `NEXT_PUBLIC_PLATFORM_CURRENCY` | Must match `PLATFORM_CURRENCY` in `backend/.env` (EGP). |

Backend `FRONTEND_URL` must be `http://localhost:3001` (CORS with credentials).

Stripe test cards: `4242 4242 4242 4242` succeeds, `4000 0000 0000 0002` is declined. Any future expiry and any CVC.

## How it is built

- **Same-origin API.** The browser calls `/api/...`. `next.config.ts` rewrites that to the backend, so the httpOnly `access_token` / `refresh_token` cookies just work. No token ever touches `localStorage` (ACC-19). `src/lib/api.ts` retries once after `POST /auth/refresh` when a request gets 401.
- **Route protection.** `src/proxy.ts` (Next 16's replacement for middleware) sends guests to `/login?next=…` and wrong roles to `/forbidden`. This is only for UX — the backend guards are the real boundary.
- **Shared UI.** `src/components/ui.tsx` (client components) and `src/components/styles.ts` (plain style tokens that are safe in server components) come from the Figma "roam prototype (final)" layer.

## Rendering decisions

| Page | Strategy | Why |
|---|---|---|
| `/blog/[id]`, `/authors/[id]`, `/explore/[id]` | **ISR** (`revalidate` 60–120 s, on-demand via `generateStaticParams() → []`) | Public content that is read far more often than it changes. Likes and comments load client-side so they stay live. |
| `/`, `/flights`, `/flights/[id]`, `/hotels`, `/hotels/[id]`, `/blog`, `/explore`, `/trips` | **Dynamic SSR** (`force-dynamic`) | Live seat and room availability, query-string searches and per-user data must be fresh on every request. Server components forward the visitor's cookie. |
| Checkout, passengers, itinerary editor, blog editor, profile, notifications, moderator and admin dashboards | **Client components** | Highly interactive (timers, Stripe Elements, forms, drag/reorder) and private. |
| Reference data (airports, cities, countries) | Data cache, 1 h | Changes rarely. |

## Folder map

```
src/app/(auth)        login, register, change-password
src/app/(main)        everything inside the app shell
  flights, hotels, checkout/[type]/[id], trips          booking flows
  itineraries, explore                                 trip planning
  blog, authors                                        community
  airline, hotel-admin, admin                          role dashboards
src/components         shell, ui kit, search widget, report/moderation buttons
src/lib                api client, server fetch helpers, formatting, types
```
