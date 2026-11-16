
import {
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
  BadRequestException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import axios from 'axios';

interface ExchangeRateResponse {
  success: boolean;
  base: string;
  date: string;
  rates: Record<string, number>;
}

@Injectable()
export class ExchangeRateService {
  private readonly apiUrl = 'https://api.fxratesapi.com/latest';

  constructor(
    private readonly configService: ConfigService,
  ) {}

  // Retrieve exchange rates from FXRatesAPI
  async getLatestRates(baseCurrency: string) {
    const apiKey = this.configService.get<string>(
      'FXRATES_API_KEY',
    );

    if (!apiKey) {
      throw new InternalServerErrorException(
        'FXRatesAPI key is not configured',
      );
    }

    const base = baseCurrency.trim().toUpperCase();

    try {
      const response = await axios.get<ExchangeRateResponse>(
        this.apiUrl,
        {
          params: {
            api_key: apiKey,
            base,
            format: 'json',
          },
          timeout: 10000,
        },
      );

      if (!response.data.success || !response.data.rates) {
        throw new ServiceUnavailableException(
          'Unable to retrieve exchange rates',
        );
      }

      return response.data;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }

      throw new ServiceUnavailableException(
        'FXRatesAPI is currently unavailable',
      );
    }
  }

  // Convert an amount between two currencies
  async convertCurrency(
    amount: number,
    fromCurrency: string,
    toCurrency: string,
  ) {
    if (!Number.isFinite(amount) || amount < 0) {
      throw new BadRequestException('Invalid amount');
    }

    const from = fromCurrency.trim().toUpperCase();
    const to = toCurrency.trim().toUpperCase();

    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) {
      throw new BadRequestException(
        'Invalid currency code',
      );
    }

    // No conversion needed
    if (from === to) {
      return {
        originalAmount: amount,
        convertedAmount: amount,
        fromCurrency: from,
        toCurrency: to,
        exchangeRate: 1,
      };
    }

    const exchangeData = await this.getLatestRates(from);

    const exchangeRate = exchangeData.rates[to];

    if (
      typeof exchangeRate !== 'number' ||
      !Number.isFinite(exchangeRate) ||
      exchangeRate <= 0
    ) {
      throw new BadRequestException(
        `Exchange rate unavailable for ${to}`,
      );
    }

    return {
      originalAmount: amount,
      convertedAmount: amount * exchangeRate,
      fromCurrency: from,
      toCurrency: to,
      exchangeRate,
      rateDate: exchangeData.date,
    };
  }
}
