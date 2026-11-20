import { jest } from '@jest/globals';
import { Types } from 'mongoose';
import { PaymentsService } from './payments.service';
import { BookingType, PaymentStatus } from './schemas/payment.schema';

describe('PAY-01 PaymentIntent creation', () => {
  it('uses one Stripe idempotency key and MongoDB identity on concurrent requests', async () => {
    const userId = new Types.ObjectId().toHexString();
    const bookingId = new Types.ObjectId().toHexString();
    const currency = (process.env.PLATFORM_CURRENCY ?? 'USD').toUpperCase();
    const intent = { id: 'pi_concurrent', client_secret: 'offline-only' };
    const create = jest.fn(
      async (_params: unknown, _options: unknown) => intent,
    );
    const upsert = jest.fn(
      async (filter: { _id: Types.ObjectId }, _update: unknown) => ({
        id: String(filter._id),
        status: PaymentStatus.PENDING,
      }),
    );
    const service = new PaymentsService(
      { findOne: async () => null, findOneAndUpdate: upsert } as never,
      { exists: async () => true } as never,
      { paymentIntents: { create } } as never,
      {
        hotel: {
          getBookingForPayment: async () => ({
            userId,
            status: 'pending_payment',
            holdExpiresAt: new Date(Date.now() + 60_000),
            policiesAccepted: true,
            totalAmount: 100,
            currency,
          }),
        },
      } as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const request = { bookingType: BookingType.HOTEL, bookingId };
    const [first, second] = await Promise.all([
      service.createPayment(userId, request),
      service.createPayment(userId, request),
    ]);

    expect(first).toEqual(second);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0]).toEqual(create.mock.calls[1]);
    expect(create.mock.calls[0][1]).toEqual({
      idempotencyKey: `booking-payment:${first.paymentId}`,
    });
    expect(upsert.mock.calls[0]).toEqual(upsert.mock.calls[1]);
  });
});
