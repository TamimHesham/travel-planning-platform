import { ServiceUnavailableException } from '@nestjs/common';
import { BookingGateway } from './interfaces/booking-gateway.interface';
import { BookingType } from './schemas/payment.schema';

export const BOOKING_GATEWAYS = 'BOOKING_GATEWAYS';

const notReady = (name: string): BookingGateway => {
  const fail = () => {
    throw new ServiceUnavailableException(`${name} is not connected yet`);
  };
  return {
    getBookingForPayment: fail,
    confirmPayment: fail,
    markRefunded: fail,
  };
};

/** Replace each stub with Member 4's real service when it is merged. */
export const bookingGatewaysProvider = {
  provide: BOOKING_GATEWAYS,
  useFactory: (): Record<BookingType, BookingGateway> => ({
    [BookingType.FLIGHT]: notReady('Flight bookings'),
    [BookingType.HOTEL]: notReady('Hotel bookings'),
  }),
};