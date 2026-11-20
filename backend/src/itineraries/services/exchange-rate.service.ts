import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import axios from 'axios';
import type { Connection } from 'mongoose';

interface ExchangeRates {
  success: boolean;
  base: string;
  date: string;
  rates: Record<string, number>;
}

@Injectable()
export class ExchangeRateService {
  private refresh?: Promise<ExchangeRates>;

  constructor(
    private readonly config: ConfigService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  private async loadRates(): Promise<ExchangeRates> {
    const cache = this.connection.collection<{
      _id: string;
      data: ExchangeRates;
    }>('exchange_rate_cache');
    const day = new Date().toISOString().slice(0, 10);
    const latest = await cache.findOne({}, { sort: { _id: -1 } });
    if (latest?._id === day) return latest.data;

    let data: ExchangeRates;
    try {
      const key = this.config.get<string>('FXRATES_API_KEY');
      if (!key) throw new Error('FXRatesAPI key missing');
      ({ data } = await axios.get<ExchangeRates>(
        'https://api.fxratesapi.com/latest',
        {
          params: { api_key: key, base: 'USD' },
          timeout: 10_000,
        },
      ));
      if (
        !data.success ||
        !data.rates ||
        data.base !== 'USD' ||
        !Number.isFinite(Date.parse(data.date))
      )
        throw new Error('Invalid rate response');
    } catch {
      if (latest) return latest.data;
      throw new ServiceUnavailableException(
        'Exchange rates are currently unavailable',
      );
    }
    const result = await cache.findOneAndUpdate(
      { _id: day },
      { $setOnInsert: { data } },
      { upsert: true, returnDocument: 'after' },
    );
    return result?.data ?? data;
  }

  async getLatestRates(baseCurrency: string) {
    const base = baseCurrency.trim().toUpperCase();
    this.refresh ??= this.loadRates().finally(() => {
      this.refresh = undefined;
    });
    const data = await this.refresh;
    const rates: Record<string, number> = { ...data.rates, USD: 1 };
    const denominator = rates[base];
    if (!Number.isFinite(denominator) || denominator <= 0) {
      throw new BadRequestException(`Exchange rate unavailable for ${base}`);
    }
    return {
      ...data,
      base,
      rates: Object.fromEntries(
        Object.entries(rates).map(([code, value]) => [
          code,
          value / denominator,
        ]),
      ),
    };
  }

  async convertCurrency(
    amount: number,
    fromCurrency: string,
    toCurrency: string,
  ) {
    if (!Number.isFinite(amount) || amount < 0)
      throw new BadRequestException('Invalid amount');
    const from = fromCurrency.trim().toUpperCase();
    const to = toCurrency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) {
      throw new BadRequestException('Invalid currency code');
    }

    const data = from === to ? undefined : await this.getLatestRates(from);
    const exchangeRate = data ? data.rates[to] : 1;
    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
      throw new BadRequestException(`Exchange rate unavailable for ${to}`);
    }
    return {
      originalAmount: amount,
      convertedAmount: amount * exchangeRate,
      fromCurrency: from,
      toCurrency: to,
      exchangeRate,
      rateDate: data?.date,
    };
  }
}
