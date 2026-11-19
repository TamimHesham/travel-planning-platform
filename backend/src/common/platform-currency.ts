import { BadRequestException } from '@nestjs/common';

export function platformCurrency(): string {
  return (process.env.PLATFORM_CURRENCY ?? 'USD').trim().toUpperCase();
}

export function requirePlatformCurrency(currency: string): string {
  const configured = platformCurrency();
  if (currency.trim().toUpperCase() !== configured) {
    throw new BadRequestException(`Price currency must be ${configured}`);
  }
  return configured;
}
