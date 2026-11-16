import { calculateRefund, daysUntil } from './refund-calculator';

describe('calculateRefund', () => {
  const tiers = [
    { daysBefore: 0, refundPercentage: 0 },
    { daysBefore: 3, refundPercentage: 50 },
    { daysBefore: 7, refundPercentage: 100 },
  ];

  it('uses the tier with the highest threshold not exceeding days remaining', () => {
    expect(calculateRefund(tiers, 10, 1000)).toEqual({
      percentage: 100,
      amount: 1000,
    });
    expect(calculateRefund(tiers, 7, 1000).percentage).toBe(100);
    expect(calculateRefund(tiers, 5, 1000)).toEqual({
      percentage: 50,
      amount: 500,
    });
    expect(calculateRefund(tiers, 3, 1000).percentage).toBe(50);
    expect(calculateRefund(tiers, 1, 1000).percentage).toBe(0);
  });

  it('returns 0% when no tier applies', () => {
    const onlyFar = [{ daysBefore: 7, refundPercentage: 100 }];
    expect(calculateRefund(onlyFar, 2, 500)).toEqual({
      percentage: 0,
      amount: 0,
    });
  });

  it('returns 0% when there are no tiers', () => {
    expect(calculateRefund([], 10, 500).percentage).toBe(0);
  });

  it('rounds the amount to 2 decimals', () => {
    expect(calculateRefund([{ daysBefore: 0, refundPercentage: 33 }], 1, 100.1))
      .toEqual({ percentage: 33, amount: 33.03 });
  });
});

describe('daysUntil', () => {
  it('returns whole days remaining', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    expect(daysUntil(new Date('2026-12-04T12:00:00Z'), now)).toBe(3);
    expect(daysUntil(new Date('2026-11-30T00:00:00Z'), now)).toBe(-1);
  });
});