const ZERO_DECIMAL = new Set([
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'JPY',
  'KMF',
  'KRW',
  'MGA',
  'PYG',
  'RWF',
  'UGX',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF',
]);

export function toStripeAmount(amount: number, currency: string): number {
  return Math.round(
    amount * (ZERO_DECIMAL.has(currency.toUpperCase()) ? 1 : 100),
  );
}
