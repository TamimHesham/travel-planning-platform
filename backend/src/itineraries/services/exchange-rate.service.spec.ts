import { jest } from '@jest/globals';
import axios from 'axios';
import { ExchangeRateService } from './exchange-rate.service';

describe('ITN-18 exchange rate caching', () => {
  afterEach(() => jest.restoreAllMocks());

  it('uses today’s stored rates for several source currencies', async () => {
    const date = new Date().toISOString().slice(0, 10);
    const latest = {
      _id: date,
      data: { success: true, base: 'USD', date, rates: { EUR: 0.5, EGP: 50 } },
    };
    const fetch = jest.spyOn(axios, 'get');
    const service = new ExchangeRateService(
      {} as never,
      {
        collection: () => ({ findOne: async () => latest }),
      } as never,
    );

    await expect(
      service.convertCurrency(2, 'EUR', 'EGP'),
    ).resolves.toMatchObject({
      convertedAmount: 200,
      rateDate: date,
    });
    await expect(
      service.convertCurrency(1, 'USD', 'EUR'),
    ).resolves.toMatchObject({
      convertedAmount: 0.5,
      rateDate: date,
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns the last stored rates and rate date if refresh fails', async () => {
    const date = '2020-01-05';
    const latest = {
      _id: date,
      data: { success: true, base: 'USD', date, rates: { EUR: 0.5 } },
    };
    const fetch = jest
      .spyOn(axios, 'get')
      .mockRejectedValueOnce(new Error('offline'));
    const service = new ExchangeRateService(
      { get: () => 'offline-only' } as never,
      {
        collection: () => ({ findOne: async () => latest }),
      } as never,
    );

    await expect(
      service.convertCurrency(10, 'USD', 'EUR'),
    ).resolves.toMatchObject({
      convertedAmount: 5,
      rateDate: date,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
