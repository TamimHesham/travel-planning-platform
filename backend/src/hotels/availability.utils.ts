export interface DatePeriod {
  startDate: Date;
  endDate: Date;
}

export interface CancellationTierRule {
  daysBeforeCheckIn: number;
  refundPercentage: number;
}

export interface OccupancyRoom {
  capacity: number;
  pricePerNight: number;
}

export function isOverlappingPeriod(
  requested: DatePeriod,
  blocked: DatePeriod,
): boolean {
  return (
    requested.startDate < blocked.endDate &&
    requested.endDate > blocked.startDate
  );
}

export function getRefundPercentage(
  tiers: CancellationTierRule[],
  daysBeforeCheckIn: number,
): number {
  return (
    [...tiers]
      .filter((tier) => tier.daysBeforeCheckIn <= daysBeforeCheckIn)
      .sort((left, right) => right.daysBeforeCheckIn - left.daysBeforeCheckIn)[0]
      ?.refundPercentage ?? 0
  );
}

export function isWithinBookablePeriod(
  requested: DatePeriod,
  bookablePeriods: DatePeriod[],
): boolean {
  const sorted = [...bookablePeriods].sort(
    (left, right) => left.startDate.getTime() - right.startDate.getTime(),
  );
  let coveredUntil = requested.startDate;
  for (const period of sorted) {
    if (period.endDate <= coveredUntil) {
      continue;
    }
    if (period.startDate > coveredUntil) {
      return false;
    }
    coveredUntil = period.endDate;
    if (coveredUntil >= requested.endDate) {
      return true;
    }
  }
  return false;
}

export function getCheapestQualifyingRoomPrice(
  rooms: OccupancyRoom[],
  numberOfRooms: number,
  guests: number,
): number | undefined {
  if (rooms.length < numberOfRooms) {
    return undefined;
  }

  const capacities = rooms.map((room) => room.capacity).sort((a, b) => b - a);
  if (capacities.slice(0, numberOfRooms).reduce((sum, value) => sum + value, 0) < guests) {
    return undefined;
  }

  let cheapestPrice = Number.POSITIVE_INFINITY;
  for (let index = 0; index < rooms.length; index += 1) {
    const remainingCapacities = rooms
      .filter((_, roomIndex) => roomIndex !== index)
      .map((room) => room.capacity)
      .sort((a, b) => b - a)
      .slice(0, numberOfRooms - 1);
    if (
      rooms[index].capacity +
        remainingCapacities.reduce((sum, capacity) => sum + capacity, 0) >=
      guests
    ) {
      cheapestPrice = Math.min(cheapestPrice, rooms[index].pricePerNight);
    }
  }

  return Number.isFinite(cheapestPrice) ? cheapestPrice : undefined;
}

export function hasOverlappingPeriods(periods: DatePeriod[]): boolean {
  const sorted = [...periods].sort(
    (left, right) => left.startDate.getTime() - right.startDate.getTime(),
  );
  return sorted.some(
    (period, index) =>
      index > 0 && period.startDate < sorted[index - 1].endDate,
  );
}
