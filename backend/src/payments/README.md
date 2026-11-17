# Payments, Refunds & Notifications (Member 5)

Requirements: PAY-01, PAY-02, PAY-03, GEN-01.

## Environment variables

```
STRIPE_SECRET_KEY=sk_test_...      # Stripe test mode secret key
STRIPE_WEBHOOK_SECRET=whsec_...    # from `stripe listen`
PLATFORM_CURRENCY=EGP              # single platform currency (GEN-13)
```

## Endpoints

| Method | Endpoint | Req |
|---|---|---|
| GET | /api/bookings/:type/:id/policies | PAY-02 |
| POST | /api/bookings/:type/:id/accept-policies | PAY-02 |
| POST | /api/payments | PAY-01 |
| POST | /api/payments/:id/retry | PAY-01 |
| GET | /api/payments/:id | PAY-01 |
| POST | /api/payments/webhook | PAY-01 |
| GET | /api/refunds/:id | PAY-03 |
| GET | /api/notifications | GEN-01 |
| GET | /api/notifications/unread-count | GEN-01 |
| PATCH | /api/notifications/:id/read | GEN-01 |
| PATCH | /api/notifications/read-all | GEN-01 |

`:type` is `flight` or `hotel`.

## Payment flow

1. User accepts the provider policies (stored with a timestamp).
2. `POST /payments` creates a Stripe PaymentIntent and returns a `clientSecret`.
3. The frontend confirms the payment with Stripe Elements. Card data never reaches the backend.
4. Stripe calls `POST /payments/webhook`. After the signature is verified and `payment_intent.succeeded` arrives, the booking is confirmed. Bookings are never confirmed any other way.
5. On failure the user may retry until the hold expires. When the hold expires, the PaymentIntent is cancelled.
6. A payment that succeeds after the hold expired is refunded in full automatically.

Only the Stripe payment ID, amount, currency and status are stored.

## Refunds

The refund percentage comes from the provider's cancellation tiers: the tier with
the highest day threshold not exceeding the days remaining, otherwise 0%.
Provider cancellations refund 100%. Refunds go through the Stripe Refunds API
and have the status pending, refunded or failed.

## Integration with the booking modules

Payments depends only on the `BookingGateway` interface
(`interfaces/booking-gateway.interface.ts`). The booking services provide:

- `getBookingForPayment(bookingId)`
- `confirmPayment(bookingId, paymentId)` (idempotent)
- `markRefunded(bookingId, { refundId, amount, status })` (idempotent)

The booking modules call:

- `PaymentsService.cancelPaymentIntent(type, bookingId)` when a hold expires
- `RefundsService.previewRefund(type, bookingId, userId)` before a cancellation
- `RefundsService.issueRefund(type, bookingId, reason)` after a cancellation
- `NotificationsService.create(userId, type, title, message, metadata)` to notify users

## Local webhook testing

```
stripe listen --forward-to localhost:3000/api/payments/webhook
```

Copy the printed `whsec_...` into `STRIPE_WEBHOOK_SECRET`. The Express app needs
`rawBody: true` in `NestFactory.create`, otherwise signature verification fails.