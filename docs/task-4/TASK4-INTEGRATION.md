# Task 4 booking and integration contract

This document records the Task 4 implementation against the reviewed mandatory requirements workbook. Booking modules own booking, passenger, seat-claim, and room-night-claim data. They do not declare competing Flight, Airline, Hotel, Room, Payment, or Refund models.

Task 4 is merged into `develop`. This document reflects the current integration with the merged Task 2, Task 3, and Task 5 modules.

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

`FlightBookingsService.availability(flightId, cabinCategory)` returns `{ flightId, cabinCategory, capacity, booked, held, available }`. Booked and held seats come from booking-owned claims. The merged `FlightsService.search` and `findDetails` call it and return `bookedSeats`, `heldSeats`, and `availableSeats`; search excludes cabins without enough seats for adults and children (infants do not occupy a seat). Cabin updates cannot lower capacity below booked seats plus active holds, and occupied cabins cannot be removed.

`POST /api/flight-bookings/hold` and `POST /api/flight-bookings` share the create-and-hold operation; a client must call one, not both. It creates a `pending_payment` booking and atomically claims one seat per adult/child on each segment. Infants have no seat and are charged 10% of the cabin fare. There must be at least one adult, no more infants than adults, and passenger type must match age on outbound departure. Extra-bag count is capped by `maxExtraBagsPerPassenger`, the fee is per bag, and one weight per extra bag is required. The agreed Task 2 cabin contract supplies `freeBaggageAllowanceKg`, which Task 4 uses as the per-bag weight limit required by FLT-08. The booking snapshot also accepts `freeBaggageAllowanceBags` (or `freeBagsAllowed`), but the agreed Task 2 cabin fields do not include a free-bag count; Task 2 should expose that field for the FLT-04/FLT-19 summary.

One segment means one-way; two segments in outbound/return order create one booking, one reference, and one total payment amount. The outbound segment's cancellation policy is used for traveler-initiated cancellation. Policy thresholds should expose the workbook's `days before departure` and `refund percentage`; the adapter currently recognizes `daysBeforeDeparture` / `daysBefore` / `thresholdDays` and `refundPercentage` / `refundPercent`.

The merged Task 2 `FlightsService.cancel` persists a provider cancellation, calls `handleFlightCancellation(flightId)`, and creates in-app notifications for affected travelers. Pending bookings expire; confirmed bookings are cancelled with a 100% refund and their claims are released. Task 5's refund sweep processes the pending refund. Schedule updates call `handleFlightScheduleChange(...)`, update booked segment snapshots, and notify travelers. Booking creation and payment confirmation reject inactive airlines. The two existing moderator booking-report routes filter flights by the authenticated moderator's airline assignment and use `listForFlight` / `exportPassengerCsv`; public flight responses contain no passenger or booking data.

## Task 3 hotel interface

The merged Task 3 `HotelsService` and Task 4 `HotelBookingsService` share `HotelBooking` and `HotelRoomNightClaim` models. Each `Room._id` is one bookable room. Search, detail, and moderator room-status queries account for active booking claims and provider blocks. Reservation nights are check-in inclusive and check-out exclusive. Availability edits, blocks, and room deactivation reject changes that conflict with active claims. A reservation is held for 10 minutes and all room-night claims are written in one transaction.

`POST /api/hotel-bookings` takes one `roomAllocations` entry per distinct room, with adults and child ages (0-17). It requires at least one adult across the reservation, checks each room's max occupancy, requires all rooms to belong to the same hotel, snapshots each room's price, and claims every room-night in one MongoDB transaction. Any conflict or blocked night rejects the whole reservation. The hold lasts 10 minutes.

Hotel moderators are assignment-checked before the provider service calls `listForHotel(hotelId, page)` for reservation listings. `canReview(userId, bookingId)` gates Task 3's hotel-review APIs on the user's completed stay.

Hotel cancellation tiers should expose days before check-in and refund percentage; the adapter recognizes `daysBeforeCheckIn` / `daysBefore` / `thresholdDays` and `refundPercentage` / `refundPercent`.

## Task 5 payment and refund interface

Both booking modules export their services and are connected through Task 5's `bookingGatewaysProvider`. Before creating a Stripe PaymentIntent, the payment service records policy acceptance on the relevant booking service and stores the policy snapshot. After a verified successful webhook, it calls `confirmPayment(bookingId, paymentId)`; expired holds or missing policy acceptance are rejected, and active claims become booked in a transaction. A late successful payment is sent to the full-refund workflow; failed or expired payments never confirm a booking.

Holds expire after 10 minutes. Each booking service runs an expiry sweep and exposes `expireHolds()`; Task 5's payment sweep cancels PaymentIntents for expired bookings. TTL claim indexes are a cleanup backstop; availability ignores expired holds immediately.

Traveler cancellations return `refundAmount`, `refundStatus`, and booking details. Provider-initiated flight cancellation is a 100% refund. Task 5's refund service sweeps cancelled bookings and calls the gateway's `markRefundStatus` after processing Stripe; it sends refund notifications. Task 2 sends booking-cancelled, hold-expired, and schedule-change notifications from the booking service's results.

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

Task 3 currently exposes review creation, editing, deletion, and listing under `/api/hotels/:hotelId/reviews`; it uses `HotelBookingsService.canReview` to verify a completed stay. The workbook's alternative `/api/hotel-bookings/:id/review` path is not implemented. Swagger is served at `/api/docs`.
