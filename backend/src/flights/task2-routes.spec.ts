import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { AirlinesController } from '../airlines/airlines.controller';
import { ProviderBookingsController } from '../admin/provider-bookings.controller';
import { ReferenceDataController } from '../reference-data/reference-data.controller';
import { FlightsController } from './flights.controller';

function route(controller: object, methodName: string) {
  const handler = (controller as Record<string, unknown>)[methodName] as object;
  return {
    path: Reflect.getMetadata(PATH_METADATA, handler),
    method: Reflect.getMetadata(METHOD_METADATA, handler),
  };
}

describe('Task 2 HTTP route contract', () => {
  it('exposes the required airport reference paths', () => {
    expect(route(ReferenceDataController.prototype, 'findAllAirportsAtRequiredPath'))
      .toEqual({ path: 'airports', method: RequestMethod.GET });
    expect(route(ReferenceDataController.prototype, 'findAirportByIataCodeAtRequiredPath'))
      .toEqual({ path: 'airports/:iataCode', method: RequestMethod.GET });
  });

  it('exposes the flight cancellation and report routes from the API contract', () => {
    expect(route(FlightsController.prototype, 'cancelPost'))
      .toEqual({ path: ':flightId/cancel', method: RequestMethod.POST });
    expect(route(ProviderBookingsController.prototype, 'flightBookings'))
      .toEqual({ path: 'flights/:id/bookings', method: RequestMethod.GET });
    expect(route(FlightsController.prototype, 'getPassengerExport'))
      .toEqual({ path: ':flightId/passengers/export', method: RequestMethod.GET });
  });

  it('exposes the airline baggage and cancellation policy PUT routes', () => {
    expect(route(AirlinesController.prototype, 'putBaggagePolicy'))
      .toEqual({ path: ':id/baggage-policy', method: RequestMethod.PUT });
    expect(route(AirlinesController.prototype, 'replaceCancellationPolicy'))
      .toEqual({ path: ':id/cancellation-policy', method: RequestMethod.PUT });
  });
});
