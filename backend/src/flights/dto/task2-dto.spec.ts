import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateCabinInventoryDto,
  UpdateCabinInventoryDto,
} from './cabin-inventory.dto';
import { SearchFlightsDto } from './search-flights.dto';

describe('Task 2 flight DTO acceptance rules', () => {
  const validCabin = {
    category: 'economy',
    totalSeats: 100,
    price: 250,
    currency: 'EGP',
    freeBaggageAllowanceKg: 23,
    freeBaggageAllowanceBags: 1,
    extraBaggagePrice: 20,
    maxExtraBagsPerPassenger: 2,
  };

  it('accepts a cabin with the required baggage fields', async () => {
    const dto = plainToInstance(CreateCabinInventoryDto, validCabin);
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects a missing free-bag count and a zero extra-bag price', async () => {
    const missingAllowance = { ...validCabin };
    delete (missingAllowance as Partial<typeof validCabin>).freeBaggageAllowanceBags;
    const zeroExtraBagPrice = { ...validCabin, extraBaggagePrice: 0 };
    const missingErrors = await validate(
      plainToInstance(CreateCabinInventoryDto, missingAllowance),
    );
    const priceErrors = await validate(
      plainToInstance(CreateCabinInventoryDto, zeroExtraBagPrice),
    );
    expect(missingErrors.map((error) => error.property)).toContain(
      'freeBaggageAllowanceBags',
    );
    expect(priceErrors.map((error) => error.property)).toContain(
      'extraBaggagePrice',
    );
  });

  it('allows a zero free-bag weight limit but rejects a zero extra-bag update price', async () => {
    const validZeroWeight = await validate(
      plainToInstance(UpdateCabinInventoryDto, {
        freeBaggageAllowanceKg: 0,
      }),
    );
    const invalidPrice = await validate(
      plainToInstance(UpdateCabinInventoryDto, { extraBaggagePrice: 0 }),
    );
    expect(validZeroWeight).toHaveLength(0);
    expect(invalidPrice.map((error) => error.property)).toContain(
      'extraBaggagePrice',
    );
  });

  it('requires search dates to be local calendar dates', async () => {
    const base = {
      departureAirportCode: 'CAI',
      arrivalAirportCode: 'LHR',
      departureDate: '2026-12-15',
    };
    const validErrors = await validate(plainToInstance(SearchFlightsDto, base));
    const timeIncludedErrors = await validate(
      plainToInstance(SearchFlightsDto, {
        ...base,
        departureDate: '2026-12-15T09:00:00Z',
      }),
    );
    expect(validErrors).toHaveLength(0);
    expect(timeIncludedErrors.map((error) => error.property)).toContain(
      'departureDate',
    );
  });
});
