import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

// ACC-17 transport values only; not Member 4's schema or lifecycle implementation.
export enum InspectionBookingType {
  FLIGHT = 'flight',
  HOTEL = 'hotel',
}
export enum InspectionBookingStatus {
  PENDING_PAYMENT = 'pending_payment',
  CONFIRMED = 'confirmed',
  COMPLETED = 'completed',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
}

export class ListAdministrativeBookingsDto {
  @ApiPropertyOptional({ enum: InspectionBookingType })
  @IsOptional()
  @IsEnum(InspectionBookingType)
  type?: InspectionBookingType;

  @ApiPropertyOptional({ enum: InspectionBookingStatus })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? ((
          {
            PendingPayment: 'pending_payment',
            Confirmed: 'confirmed',
            Completed: 'completed',
            Expired: 'expired',
            Cancelled: 'cancelled',
          } as Record<string, string>
        )[value] ?? value)
      : value,
  )
  @IsEnum(InspectionBookingStatus)
  status?: InspectionBookingStatus;

  @ApiPropertyOptional({
    format: 'date',
    description:
      'Inclusive travel-start date YYYY-MM-DD. Flight: UTC departure date; hotel: check-in calendar date. Dates are interpreted in UTC.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    format: 'date',
    description:
      'Inclusive travel-start upper date YYYY-MM-DD, using the same convention as from',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
    description: 'Page number; fixed page size 10 (GEN-05)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(Math.floor(Number.MAX_SAFE_INTEGER / 10))
  page: number = 1;
}

export class InspectionPartyDto {
  @ApiProperty() id: string;
  @ApiProperty({
    description:
      'Display name only; no email, passenger identity or credentials',
  })
  name: string;
}

export class InspectionDatesDto {
  @ApiProperty({
    description:
      'Flight departure instant with timezone, or hotel check-in YYYY-MM-DD',
  })
  start: string;
  @ApiProperty({
    description:
      'Flight arrival instant with timezone, or hotel check-out YYYY-MM-DD',
  })
  end: string;
}

export class InspectionAmountDto {
  @ApiProperty({ minimum: 0 }) value: number;
  @ApiProperty({
    description:
      'Platform currency code; no payment credentials or currency conversion',
  })
  currency: string;
}

export class InspectionFlightSegmentDto {
  @ApiProperty() flightId: string;
  @ApiProperty({
    type: InspectionPartyDto,
    description: 'Airline for this segment; may differ on the return segment',
  })
  provider: InspectionPartyDto;
  @ApiProperty({ type: InspectionDatesDto }) dates: InspectionDatesDto;
}

export class AdministrativeBookingDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: InspectionBookingType }) type: InspectionBookingType;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Null if the booking has not yet received a confirmation reference',
  })
  reference: string | null;
  @ApiProperty({ type: InspectionPartyDto }) user: InspectionPartyDto;
  @ApiProperty({
    type: [InspectionPartyDto],
    description: 'Distinct airlines across all flight segments, or one hotel',
  })
  providers: InspectionPartyDto[];
  @ApiProperty({
    type: InspectionPartyDto,
    description:
      'Compatibility alias for the first provider; use providers and segments for multi-airline travel',
  })
  provider: InspectionPartyDto;
  @ApiPropertyOptional({
    type: [InspectionFlightSegmentDto],
    description: 'Ordered flight segments only; omitted for hotel bookings',
  })
  segments?: InspectionFlightSegmentDto[];
  @ApiProperty({ type: InspectionDatesDto }) dates: InspectionDatesDto;
  @ApiProperty({ type: InspectionAmountDto }) amount: InspectionAmountDto;
  @ApiProperty({ enum: InspectionBookingStatus })
  status: InspectionBookingStatus;
}

export class AdministrativeBookingPageDto {
  @ApiProperty({ type: [AdministrativeBookingDto] })
  items: AdministrativeBookingDto[];
  @ApiProperty() total: number;
  @ApiProperty() page: number;
  @ApiProperty({ enum: [10] }) pageSize: number;
  @ApiProperty() totalPages: number;
}
