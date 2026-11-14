import { mapOfficialAirportRow } from './airport-dataset.mapper';

describe('mapOfficialAirportRow', () => {
  it('maps the official dataset column names to the airport schema', () => {
    expect(
      mapOfficialAirportRow({
        iata_code: ' cai ',
        name: ' Cairo International Airport ',
        city_id: ' cairo ',
        country_code: ' eg ',
        time_zone: ' Africa/Cairo ',
      }),
    ).toEqual({
      iataCode: 'CAI',
      name: 'Cairo International Airport',
      city: 'cairo',
      country: 'EG',
      timeZone: 'Africa/Cairo',
    });
  });
});
