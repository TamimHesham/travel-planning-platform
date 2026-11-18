/** Tier as stored by the provider modules. The day field name differs per module. */
export interface CancellationTier {
  daysBefore?: number;
  daysBeforeCheckIn?: number; // hotels (Member 3)
  daysBeforeDeparture?: number; // flights
  refundPercentage: number; // 0-100
}

export interface RefundCalculation {
  percentage: number;
  amount: number;
}

function thresholdOf(tier: CancellationTier): number {
  return (
    tier.daysBefore ??
    tier.daysBeforeCheckIn ??
    tier.daysBeforeDeparture ??
    Number.POSITIVE_INFINITY // tier without a threshold never applies
  );
}

/** Whole days between now and the given date (negative if already passed). */
export function daysUntil(target: Date, now: Date = new Date()): number {
  return Math.floor((target.getTime() - now.getTime()) / 86_400_000);
}

/**
 * FLT-09 / HTL-10: use the tier with the highest threshold that does not
 * exceed the days remaining. If no tier applies, the refund is 0%.
 */
export function calculateRefund(
  tiers: CancellationTier[],
  daysRemaining: number,
  totalAmount: number,
): RefundCalculation {
  const applicable = [...tiers]
    .filter((t) => thresholdOf(t) <= daysRemaining)
    .sort((a, b) => thresholdOf(b) - thresholdOf(a))[0];

  const percentage = applicable ? applicable.refundPercentage : 0;
  // Round to 2 decimals
  const amount = Math.round(totalAmount * percentage) / 100;

  return { percentage, amount };
}