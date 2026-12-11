# Itinerary module: AI usage (reconstructed prompts)

Covers PR #29 (ITN-01 itinerary editor) and PR #30 (ITN-20 public itineraries).

> **These are not the original prompts.** They were rebuilt after the fact by analysing the 8 delivered files and their PR.md files, so the same kind of files could be reproduced independently.
> **[C] Confirmed:** read directly from the files or PR.md (imports, endpoints, limits, requirement IDs).
> **[I] Inferred:** a reasonable guess about how the work was likely requested. It is not verifiable.

---

## 0. Shared context (applies to both PRs)

### Tech stack and conventions [C]
- Next.js App Router with TypeScript. `params` and `searchParams` are typed as `Promise<…>` and awaited, which is the pattern from Next.js 15 on.
- Pages are server components. Interactive parts are `'use client'` components.
- Styling uses Tailwind utility classes and shared class strings from `@/components/styles`: `card`, `input`, `blueButton`, `ghostButton`, `softButton`.
- Shared UI from `@/components/ui`: `Icon, PageTitle, Empty, Skeleton, ErrorState, Modal, Field, Badge, Pagination, Confirm, Toggle`.
- Providers from `@/components/providers`: `useAuth`, `useToast`.
- Client API from `@/lib/api`: `get, post, patch, del, upload, checkImage, ApiError`.
- Server fetch from `@/lib/server`: `serverGet` (authenticated SSR) and `publicGet(path, revalidateSeconds)`.
- Formatting from `@/lib/format`: `day, money, titleCase, dateTime, airportLocal, addDays, todayIso`.
- Reference data from `@/lib/reference` → `referenceData()` returns `{ countries, cities, airports }`.
- Types from `@/lib/types`: `Itinerary, Day, Activity, BudgetEntry, BudgetSummary, TransportCost, Country, City, Airport, Hotel, FlightResult`.
- The route group is `frontend/src/app/(main)/…`.
- Accessibility patterns: `aria-label` on icon buttons, `role="alert"` on errors, and `min-h-10`/`min-h-11` touch targets.

### Source materials the prompts would have needed
1. **[C]** The requirements document with IDs ITN-01, 03, 05, 07–10, 12, 14, 16, 18, 20, 21, 25, 26. The IDs appear in PR.md, but the full requirement text is not in the files.
2. **[I]** The backend API spec or controllers for the itinerary module. The endpoint list below is confirmed from the code.
3. **[I]** The existing shared files: `components/ui`, `components/styles`, `components/providers`, `lib/api`, `lib/server`, `lib/format`, `lib/types`, `lib/reference`. The new files only import these and assume their signatures, so the AI must have been shown them.
4. **[I]** The existing routes the new code links to: `/login?next=`, `/explore`, `/authors/[id]`, `/hotels/[id]?checkIn&checkOut&guests&rooms`, `/flights?from&to&depart&trip&ret&out`, `/flights/[id]`.
5. **[I]** The existing `AdminModerate` and `ReportButton` components, which PR.md says come from the "blog reading PR".

### Prompt 0: project context (send first) [I]
```
You are working on the frontend of our Travel Planning and Booking Platform
(Next.js App Router, TypeScript, Tailwind). Here are our shared files:
[paste components/ui.tsx, components/styles.ts, components/providers.tsx,
lib/api.ts, lib/server.ts, lib/format.ts, lib/types.ts, lib/reference.ts]
and the itinerary API spec: [paste backend routes / Swagger].
Rules: reuse these components and helpers only, no new libraries; pages are
server components and interactive parts are 'use client' components; every
async action shows loading, error (role="alert") and success (toast) states;
icon-only buttons need aria-labels; default currency is EGP.
Reply "ready" and wait for the first task.
```

---

## PR #29: ITN-01 itinerary editor (5 files)

### API endpoints used [C]
| Purpose | Method and path |
|---|---|
| List / create | `GET /itineraries?page`, `POST /itineraries` |
| Read / update / delete | `GET`, `PATCH`, `DELETE /itineraries/:id` (PATCH accepts `title`, `startDate`, `isPublic`) |
| Currencies | `GET /reference-data/currencies` → `{ items: string[] }` |
| Days | `POST /itineraries/:id/days`, `PATCH …/days/:dayId`, `DELETE …/days/:dayId`, `PATCH …/days/reorder { dayIds }` |
| Activities | `POST …/days/:dayId/activities`, `PATCH`/`DELETE …/activities/:aid` |
| Photos | `POST …/activities/:aid/images` (FormData `file`), `DELETE …/images/:imgId` |
| Budget | `GET /itineraries/:id/budget-summary?currency`, `POST`/`PATCH`/`DELETE /itineraries/:id/budgets[/:id]`, same for `/transport-costs` |
| Booking search | `GET /itineraries/:id/hotels?firstDayId&guests`, `GET /itineraries/:id/flights?departureAirportCode&tripType` |

### Constraints [C]
- Title is required, at most 100 characters. At least one country. Start date defaults to today + 30 days.
- At most 60 days; the "Add day" button is disabled at 60. A day's city must be in the itinerary's countries. Notes are at most 2000 characters.
- Activity: name at most 120 and required; description at most 1000; optional time; optional cost ≥ 0 with a currency.
- Photos: JPG/PNG only, at most 5 MB (via `checkImage`), at most 5 per activity, multiple uploads at once.
- Budget categories: accommodation, food, transportation, activities, other. Transport modes: flight, train, bus, car, other. Budget description at most 200 characters.
- Deleting anything asks for confirmation through `Confirm`. Moving a day up or down calls reorder, and the server recalculates dates.
- Hotels: guests 1–6, default 2. Check-in is the date of the group's first day; check-out is check-in plus the number of days in the group.
- Flights: default origin CAI; one-way or round trip; return on the last day's date.

### Chronological prompts

**P11-1: `itineraries/page.tsx`** [C: content / I: wording]
```
Create frontend/src/app/(main)/itineraries/page.tsx: a server component with
metadata title "Itineraries" that loads countries with referenceData() and
renders <ItineraryList countries={countries} />.
```

**P11-2: `itineraries/ItineraryList.tsx`** (ITN-01, ITN-03, ITN-25 inferred)
```
Create the 'use client' ItineraryList({ countries }). Load GET /itineraries
with pagination ({ items, totalPages }) and show Skeleton, ErrorState with a
retry button, or an Empty state (actions: "Create your first itinerary" and a
link to /explore). Show a grid of cards: title, a Public/Private Badge,
country names, start date, number of days, the ordered unique cities joined
with "→", an Open button and a delete button.
A "New itinerary" button opens a Modal with a title (max 100), country
checkboxes and a start date (default today+30). Validate on the client and
show per-field errors. POST /itineraries, then go to /itineraries/:id.
Delete uses Confirm ("…and all its days, activities and budget will be
permanently deleted"), then shows a toast and reloads.
```

**P11-3: `itineraries/[id]/page.tsx`**
```
Create the itinerary detail route: await params.id, load
{ cities, countries, airports } from referenceData() and render
<Editor id cities countries airports />. Metadata title "Itinerary".
```

**P11-4: `itineraries/[id]/Editor.tsx`** (ITN-05, 07, 08, 09, 10, 12, 14, 16)
```
Create the 'use client' Editor. Load GET /itineraries/:id and the currencies.
Keep a `version` counter that goes up on every reload so the child budget
panel can refetch.
Header: a back link, the countries, start date and day count, the title with
an edit button (a modal to edit the title and start date, with the hint "Day
dates are recalculated"), a Public/Private Toggle (PATCH isPublic, with a
toast explaining that public itineraries can be cloned), a "Public view" link
to /explore/:id when public, and delete-itinerary with confirm.
Days list: each card shows "Day N · weekday date", the city, notes, buttons to
move up/down (disabled at the ends, PATCH /days/reorder with the swapped id
list), edit and delete (confirm: later days move up and their dates are
recalculated).
Day modal: a city select limited to cities whose country_code is in the
itinerary's countries, plus notes (max 2000). Limit the itinerary to 60 days.
Activities inside each day: optional time, title, description and cost. Edit,
delete and add use a modal with name (120), description (1000), time, cost
(>=0) and a currency select.
Photos: a hidden file input (jpeg/png, multiple). Reject the upload if it
would go over 5 photos, validate each file with checkImage, upload as
FormData. Show thumbnails with a remove button (confirm).
Right column: <BudgetPanel it version currencies airports reload={load} />.
Use one shared run(fn, successMsg) helper for API calls, toasts and reloads.
```

**P11-5: `itineraries/[id]/BudgetPanel.tsx`** (ITN-18, ITN-26, plus the booking part of the brief)
```
Create the 'use client' BudgetPanel({ it, version, currencies, airports,
reload }).
1) Summary card: a "Show in" currency select (default EGP). Load GET
   /budget-summary?currency again whenever the currency or version changes.
   Show convertedTotal, "Exchange rates from <latest rate date>" (or "No
   conversion needed"), any warning, convertedCategoryTotals, and dayTotals
   ("Day N · city").
2) "Stays & flights" card from cityGroups: each group (city, dayCount,
   subtotal) has a "Find stays" button, and there's one "Find flights to
   <first city>" button.
3) Day expenses list with add/edit/delete: a modal with day, category
   (accommodation/food/transportation/activities/other), description (200),
   amount >= 0 and currency.
4) "Getting between cities": transport costs with from, to, mode
   (flight/train/bus/car/other), optional day, amount and currency.
StaysModal: guests 1–6 (default 2), GET /hotels?firstDayId&guests, list the
hotels with stars and "from X / night", and link to
/hotels/:id?checkIn&checkOut&guests&rooms=1.
FlightsModal: origin airport (default CAI) and one-way/round trip, GET
/flights?departureAirportCode&tripType, flatten results (an array, or
{outbound}). Round trip links to /flights?...&ret=<last day>&out=<id>;
one-way links to /flights/:id.
```

**Follow-up prompts (likely) [I]**
- F11-a: "Make the Editor and BudgetPanel stay in sync. After any expense or day change, the totals must refresh." (This explains the `version` prop.)
- F11-b: "The city select must only show cities from the chosen countries, and editing an existing day must preselect its city id." (This explains the `cityId()` helper.)
- F11-c: "Add aria-labels to all icon buttons and make every error message role=alert."
- F11-d: "Write the PR title, description, requirement list and the file list for PR #29." (This produced PR.md.)

---

## PR #30: ITN-20 public itineraries (3 files)

### API endpoints used [C]
- `GET /itineraries/public/search?q&country&city&minDays&maxDays&page` → `{ items, total, totalPages }`, called through `serverGet` (SSR).
- `GET /itineraries/public/:id`, through `publicGet(…, 60)`.
- `GET /authors/:id` → `{ author: { _id, firstName, lastName } }`, through `publicGet(…, 300)`.
- `POST /itineraries/:id/clone` → `{ _id }`.

### Constraints [C]
- The search page uses `dynamic = 'force-dynamic'` because results depend on the query string.
- If min days > max days, the page shows an inline error and doesn't call the API.
- The public page is ISR: `revalidate = 60`, and `generateStaticParams()` returns `[]`, so each page is generated on first visit.
- Copy button rules: a guest sees "Sign in to copy" linking to `/login?next=/explore/:id`; a non-traveler role sees nothing; the owner sees "Edit your itinerary"; any other traveler can copy, which creates a private copy and redirects.
- Budget totals on the public page are summed per currency (budget entries, transport costs and activity costs) with no conversion.

### Chronological prompts (send after PR #29) [C: depends on PR #29 and the blog reading PR]

**P12-1: `explore/page.tsx`** (ITN-20)
```
Create frontend/src/app/(main)/explore/page.tsx, a server-rendered search
page for public itineraries (metadata "Public itineraries",
dynamic='force-dynamic'). It's a GET form (role=search) with keyword, a
country select, a city select, and min/max days (1–60). If min > max, show an
alert and don't fetch. Otherwise call serverGet('/itineraries/public/search').
Show the result count and a card grid (title, country names, number of days,
the city route joined with "→", start date) linking to /explore/:id. Keep the
filters in the Previous/Next pagination links. Use the Empty state when there
are no matches.
```

**P12-2: `explore/[id]/page.tsx`** (ITN-20, ITN-21)
```
Create the public itinerary page as ISR: export revalidate = 60 and a
generateStaticParams that returns []. Load it with
publicGet('/itineraries/public/:id', 60) and call notFound() if it fails.
generateMetadata uses the title. Fetch the owner, and the original author if
this is a copy, from /authors/:id (revalidate 300). Show "By <owner> · based
on a plan by <original>", the day count and the start date. Actions:
<CloneButton/>, <ReportButton targetType="itinerary"/> and <AdminModerate
contentType="itinerary" after="/explore"/>. List the days and their
activities with photos. Sidebar: budget totals per currency (sum budget
entries, transport costs and activity costs), the expense list, and a note
that cloning converts the budget.
```

**P12-3: `explore/[id]/CloneButton.tsx`** (ITN-21)
```
Create the 'use client' CloneButton({ id, ownerId }) using useAuth.
Guest: show "Sign in to copy", linking to /login?next=/explore/:id.
Role other than 'traveler': render nothing.
Owner: show "Edit your itinerary", linking to /itineraries/:id.
Otherwise: POST /itineraries/:id/clone, show a toast, go to the new
itinerary, and show "Copying…" while it's busy plus an error toast if it
fails.
```

**Follow-up prompts (likely) [I]**
- F12-a: "Explain why the public page uses ISR and the search page uses SSR." (The code comments explain both choices.)
- F12-b: "Write the PR title, description and dependencies for PR #30."

---

## Overall submission order
1. Prompt 0 (context and shared files)
2. P11-1 → P11-2 → P11-3 → P11-4 → P11-5, then follow-ups F11-a to F11-d
3. P12-1 → P12-2 → P12-3, then follow-ups F12-a and F12-b

## Limits of this reconstruction
- The exact wording, the number of iterations and which AI tool was used are **unknown**.
- The requirement IDs come from PR.md, but the full requirement text wasn't available. The mapping from IDs to features is **[I]**.
- The backend behaviour (date recalculation, currency conversion, hotel availability, clone crediting) happens server-side and is only confirmed by the UI text and endpoint names.
