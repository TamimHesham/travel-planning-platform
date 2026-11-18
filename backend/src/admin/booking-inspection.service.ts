import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { isISO8601, validateSync } from 'class-validator';
import { BOOKING_INSPECTION_READER } from './booking-inspection.reader';
import type {
  BookingInspectionReader,
  BookingInspectionReadRequest,
} from './booking-inspection.reader';
import {
  AdministrativeBookingDto,
  AdministrativeBookingPageDto,
  InspectionBookingStatus,
  InspectionBookingType,
  ListAdministrativeBookingsDto,
} from './dto/booking-inspection.dto';

function malformed(): never {
  throw new BadGatewayException('Invalid booking read projection from adapter');
}

function mapRecord(value: unknown): AdministrativeBookingDto {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return malformed();
  const row = value as Record<string, unknown>;
  for (const field of [
    'id',
    'userId',
    'userName',
    'startDate',
    'endDate',
    'currency',
  ]) {
    if (typeof row[field] !== 'string' || !row[field].trim())
      return malformed();
  }
  if (
    row.reference !== null &&
    (typeof row.reference !== 'string' || !row.reference.trim())
  )
    return malformed();
  if (
    !Object.values(InspectionBookingType).includes(
      row.type as InspectionBookingType,
    ) ||
    !Object.values(InspectionBookingStatus).includes(
      row.status as InspectionBookingStatus,
    ) ||
    typeof row.amount !== 'number' ||
    !Number.isFinite(row.amount) ||
    row.amount < 0 ||
    !/^[A-Z]{3}$/.test(row.currency as string)
  )
    return malformed();
  for (const field of ['startDate', 'endDate']) {
    const date = row[field] as string;
    if (
      !isISO8601(date, { strict: true }) ||
      !(row.type === InspectionBookingType.HOTEL
        ? /^\d{4}-\d{2}-\d{2}$/.test(date)
        : /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(date) &&
          Number.isFinite(Date.parse(date)))
    )
      return malformed();
  }
  if (Date.parse(row.endDate as string) < Date.parse(row.startDate as string))
    return malformed();
  if (!Array.isArray(row.providers) || !row.providers.length)
    return malformed();
  const providers = row.providers.map((value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return malformed();
    const party = value as Record<string, unknown>;
    if (
      typeof party.id !== 'string' ||
      !party.id.trim() ||
      typeof party.name !== 'string' ||
      !party.name.trim()
    )
      return malformed();
    return { id: party.id, name: party.name };
  });
  if (new Set(providers.map((p) => p.id)).size !== providers.length)
    return malformed();
  let segments: AdministrativeBookingDto['segments'];
  if (row.type === InspectionBookingType.FLIGHT) {
    if (
      !Array.isArray(row.segments) ||
      !row.segments.length ||
      row.segments.length > 2
    )
      return malformed();
    segments = row.segments.map((value: unknown) => {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        return malformed();
      const segment = value as Record<string, unknown>;
      if (typeof segment.flightId !== 'string' || !segment.flightId.trim())
        return malformed();
      const provider = providers.find((p) => p.id === segment.providerId);
      if (!provider) return malformed();
      for (const key of ['startDate', 'endDate']) {
        const date = segment[key];
        if (
          typeof date !== 'string' ||
          !isISO8601(date, { strict: true }) ||
          !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(date) ||
          !Number.isFinite(Date.parse(date))
        )
          return malformed();
      }
      if (
        Date.parse(segment.endDate as string) <
        Date.parse(segment.startDate as string)
      )
        return malformed();
      return {
        flightId: segment.flightId,
        provider: { ...provider },
        dates: {
          start: segment.startDate as string,
          end: segment.endDate as string,
        },
      };
    });
    if (
      providers.some((p) => !segments!.some((s) => s.provider.id === p.id)) ||
      Date.parse(row.startDate as string) !==
        Date.parse(segments[0].dates.start) ||
      Date.parse(row.endDate as string) !==
        Date.parse(segments[segments.length - 1].dates.end)
    )
      return malformed();
    for (let i = 1; i < segments.length; i++)
      if (
        Date.parse(segments[i].dates.start) <
        Date.parse(segments[i - 1].dates.end)
      )
        return malformed();
  } else if (providers.length !== 1 || row.segments !== undefined) {
    return malformed();
  }
  // Explicit nested allowlists: never spread the owner's raw booking, account,
  // passenger or payment objects into an administrative response.
  return {
    id: row.id as string,
    type: row.type as InspectionBookingType,
    reference: row.reference as string | null,
    user: { id: row.userId as string, name: row.userName as string },
    providers,
    provider: providers[0],
    ...(segments ? { segments } : {}),
    dates: { start: row.startDate as string, end: row.endDate as string },
    amount: { value: row.amount, currency: row.currency as string },
    status: row.status as InspectionBookingStatus,
  };
}

export function validateBookingInspectionQuery(
  input: unknown = {},
): ListAdministrativeBookingsDto {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.values(input).some((value) => value === null)
  ) {
    throw new BadRequestException(
      'Booking filters must be a non-null object with non-null fields',
    );
  }
  const dto = plainToInstance(ListAdministrativeBookingsDto, input);
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
    validationError: { target: false, value: false },
  });
  if (errors.length)
    throw new BadRequestException({
      message: 'Invalid booking filters',
      fields: errors.map((error) => error.property),
    });
  if (dto.from && dto.to && dto.from > dto.to)
    throw new BadRequestException('from must not be after to');
  return dto;
}

@Injectable()
export class BookingInspectionService {
  constructor(
    @Inject(BOOKING_INSPECTION_READER)
    private readonly reader: BookingInspectionReader,
  ) {}

  // Independent contract/mapping only until Member 4 supplies a safe reader.
  // Production HTTP deliberately returns 503; no mock reader is wired there.
  async listBookings(
    input: unknown = {},
    scope?: {
      type: InspectionBookingType;
      providerId: string;
      flightId?: string;
    },
  ): Promise<AdministrativeBookingPageDto> {
    const dto = validateBookingInspectionQuery(input);
    const page = dto.page ?? 1;
    if (scope && dto.type && dto.type !== scope.type)
      throw new BadRequestException(
        'Booking type does not match this provider endpoint',
      );
    const query: BookingInspectionReadRequest = {
      ...(scope
        ? {
            type: scope.type,
            providerId: scope.providerId,
            ...(scope.flightId ? { flightId: scope.flightId } : {}),
          }
        : {}),
      ...(dto.type ? { type: dto.type } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.from ? { from: dto.from } : {}),
      ...(dto.to ? { to: dto.to } : {}),
      offset: (page - 1) * 10,
      limit: 10,
      sort: [
        ['startDate', 'desc'],
        ['type', 'asc'],
        ['id', 'asc'],
      ],
    };
    let result: Awaited<ReturnType<BookingInspectionReader['readPage']>>;
    try {
      result = await this.reader.readPage(query);
    } catch (error: unknown) {
      // Never forward owner/adapter error messages that may contain private data.
      if (error instanceof ServiceUnavailableException) {
        throw new ServiceUnavailableException(
          'Booking inspection is temporarily unavailable',
        );
      }
      throw new BadGatewayException('Booking read dependency failed');
    }
    if (
      !result ||
      !Array.isArray(result.items) ||
      result.items.length > 10 ||
      !Number.isSafeInteger(result.total) ||
      result.total < result.items.length
    )
      return malformed();
    return {
      items: result.items.map(mapRecord),
      total: result.total,
      page,
      pageSize: 10,
      totalPages: Math.ceil(result.total / 10),
    };
  }
}
