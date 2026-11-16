import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

export const STRIPE_CLIENT = 'STRIPE_CLIENT';

export const stripeProvider = {
  provide: STRIPE_CLIENT,
  inject: [ConfigService],
  useFactory: (config: ConfigService): Stripe | null => {
    const key = config.get<string>('STRIPE_SECRET_KEY');
    if (!key) {
      // Don't crash teammates who haven't set up Stripe locally.
      new Logger('Stripe').warn(
        'STRIPE_SECRET_KEY is missing. Payment endpoints will be unavailable.',
      );
      return null;
    }
    return new Stripe(key);
  },
};