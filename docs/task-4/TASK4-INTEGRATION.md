# Task 4 booking and integration contract

This document records the Task 4 implementation against the reviewed mandatory requirements workbook. Booking modules own booking, passenger, seat-claim, and room-night-claim data. They do not declare competing Flight, Airline, Hotel, Room, Payment, or Refund models.

On the current checkout, Task 2, 3, and 5 service/controller files are still generated placeholders. The following are the integration contracts needed when those members' implementations are merged; they are not live connections yet.

## Task 2 flight interface

The flight adapter reads the shared `flights` collection and follows the flight fields Member 2 shared for integration:

```ts
Flight: {
  _id: ObjectId;
  airlineId: ObjectId;
  status: 'scheduled' | 'cancelled';
  departureAtUtc: Date;
  arrivalAtUtc: Date;
  flightNumber: string;
  cabins: Array<{
    category: 'economy' | 'premium_economy' | 'business' | 'first';
    totalSeats: number;
    price: number;
    currency: string;
    freeBaggageAllowanceKg: number;
    extraBaggagePrice: number;
    maxExtraBagsPerPassenger: number;
  }>;
}
```

`FlightBookingsService.availability(flightId, cabinCategory)` returns `{ flightId, cabinCategory, capacity, booked, held, available }`. Booked and held are counted from booking-owned claims, not a second Task 2 counter. Search/detail services should use `available` to enforce FLT-11 and FLT-17; flight updates should reject lowering `totalSeats` below `booked + held`.

`FlightBookingsService.updateCabinInventory(flightId, cabinCategory, updates)` and `removeCabinInventory(flightId, cabinCategory)` perform provider cabin mutations in MongoDB transactions. Both write the flight's internal `inventoryFence`; hold creation writes the same fence before reading cabin capacity or claiming seats. This serializes capacity reduction and removal checks with concurrent holds.

`POST /api/flight-bookings/hold` and `POST /api/flight-bookings` share the create-and-hold operation; a client must call one, not both. It creates a `pending_payment` booking and atomically claims one seat per adult/child on each segment. Infants have no seat and are charged 10% of the cabin fare. There must be at least one adult, no more infants than adults, and passenger type must match age on outbound departure. Extra-bag count is capped by `maxExtraBagsPerPassenger`, the fee is per bag, and one weight per extra bag is required. The agreed Task 2 cabin contract supplies `freeBaggageAllowanceKg`, which Task 4 uses as the per-bag weight limit required by FLT-08. The booking snapshot also accepts `freeBaggageAllowanceBags` (or `freeBagsAllowed`), but the agreed Task 2 cabin fields do not include a free-bag count; Task 2 should expose that field for the FLT-04/FLT-19 summary.

One segment means one-way; two segments in outbound/return order create one booking, one reference, and one total payment amount. The outbound segment's cancellation policy is used for traveler-initiated cancellation. Policy thresholds should expose the workbook's `days before departure` and `refund percentage`; the adapter currently recognizes `daysBeforeDeparture` / `daysBefore` / `thresholdDays` and `refundPercentage` / `refundPercent`.

After Task 2 persists a provider flight cancellation, call `FlightBookingsService.handleFlightCancellation(flightId)`. It expires pending holds, cancels confirmed bookings with a 100% refund, releases claims for every segment, and returns affected booking IDs, refund instructions, and notification recipients. After a valid schedule update, call `handleFlightScheduleChange(flightId, departureAtUtc, arrivalAtUtc)`; it updates booked segment snapshots and returns notification recipients. Flight booking creation and payment confirmation both reject inactive airlines. Moderator controllers must first verify the moderator's airline assignment, then call `listForFlight(flightId, page)` for the paginated passenger/booking report or `exportPassengerCsv(flightId)` for CSV. `listForFlight` includes per-cabin availability.

## Task 3 hotel interface

The hotel integration has to accept either a separate `rooms` collection with `hotelId` or embedded `hotels.rooms`. Room lookup currently recognizes `maxOccupancy` / `maximumOccupancy` / `capacity`, `pricePerNight` / `nightlyPrice` / `price`, active status, `blockedDates`, `blockedRanges`, and availability ranges. It also checks a `roomavailabilities` collection for date rows marked unavailable or blocked. Member 3 should confirm the canonical collection and field names before integration.

`POST /api/hotel-bookings` takes one `roomAllocations` entry per distinct room, with adults and child ages (0-17). It requires at least one adult across the reservation, checks each room's max occupancy, requires all rooms to belong to the same hotel, snapshots each room's price, and claims every room-night in one MongoDB transaction. Any conflict or blocked night rejects the whole reservation. The hold lasts 10 minutes.

`HotelBookingsService.availability(roomId, from, to)` reports whether a room is free for the full stay, after provider blocks and active booking claims. Hotel search/details should combine this with the provider's own date-range rules. Hotel moderator controllers must check assignment, then may call `listForHotel(hotelId, page)` for paginated reservations. `canReview(userId, bookingId)` exposes the completed-stay eligibility gate for a review flow.

Hotel cancellation tiers should expose days before check-in and refund percentage; the adapter recognizes `daysBeforeCheckIn` / `daysBefore` / `thresholdDays` and `refundPercentage` / `refundPercent`.

## Task 5 payment and refund interface

Both booking modules export their services. Before creating a Stripe PaymentIntent, Member 5 must record policy acceptance by calling `recordPolicyAcceptance(userId, bookingId)` on the relevant service. After a verified successful webhook, call `confirmPayment(bookingId, stripePaymentId)`; it rejects expired holds or missing policy acceptance and converts claims to booked inside a transaction. A failed or expired payment must not confirm a booking.

Holds expire after 10 minutes. Each service runs a background expiry sweep and exposes `expireHolds()` returning expired booking/reservation IDs so Member 5 can cancel matching PaymentIntents. TTL claim indexes are a cleanup backstop; availability ignores expired holds immediately.

Traveler cancellations return `refundAmount`, `refundStatus`, and booking details. Provider-initiated flight cancellation is a 100% refund. Member 5 should call `markRefundStatus(bookingId, pending|refunded|failed)` after handling Stripe and notify the user. Confirmation/cancellation/refund and hold-expiry results include the IDs needed by the notification workflow.

## Booking lifecycle and ownership

Booking statuses are `pending_payment`, `confirmed`, `completed`, `expired`, and `cancelled`. Refund status is separate: `pending`, `refunded`, or `failed`. Hold claim states are `held` or `booked`. Booking/claim expiry is stored in `holdExpiresAt`. Flight bookings complete after the final segment arrives; hotel reservations complete after the check-out date has passed.

All traveler list/detail/cancel/e-ticket routes require the existing httpOnly JWT cookie and restrict queries to the authenticated owner. Flight and hotel reports are service methods only; provider controllers must apply moderator-to-provider authorization before calling them. MongoDB Atlas transactions must be enabled for atomic booking/claim writes.

## Task 4 REST routes

- `POST /api/flight-bookings/hold` (FLT-22; alias of create-and-hold)
- `POST /api/flight-bookings` (FLT-19, FLT-21)
- `GET /api/flight-bookings` (FLT-25; paginated and grouped Upcoming/Past/Cancelled)
- `GET /api/flight-bookings/:id` (FLT-25)
- `GET /api/flight-bookings/:id/cancellation-quote` (supporting preview before confirmation)
- `POST /api/flight-bookings/:id/cancel` (FLT-26)
- `GET /api/flight-bookings/:id/e-ticket` (FLT-23; PDF)
- `GET /api/flight-bookings/availability/:flightId/:cabinCategory` (shared availability helper)
- `POST /api/hotel-bookings` (HTL-16, HTL-18)
- `GET /api/hotel-bookings` (HTL-20; paginated and grouped Upcoming/Past/Cancelled)
- `GET /api/hotel-bookings/:id` (HTL-20)
- `GET /api/hotel-bookings/:id/cancellation-quote` (supporting preview before confirmation)
- `POST /api/hotel-bookings/:id/cancel` (HTL-21)
- `GET /api/hotel-bookings/availability/:roomId?from=YYYY-MM-DD&to=YYYY-MM-DD` (shared availability helper)

The workbook also requires `POST /api/hotel-bookings/:id/review`, `PATCH /api/reviews/:id`, `DELETE /api/reviews/:id`, and `GET /api/hotels/:id/reviews` (HTL-23/HTL-24). These routes and their review/rating schema are not included in the eight-member task split or present in the current Task 3 hotel stubs. Task 4 supplies completed-booking state and `canReview`; the team must assign an owner for review APIs and rating aggregates. Swagger is served at `/api/docs`.
