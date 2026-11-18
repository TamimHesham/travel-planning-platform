import {
  BadGatewayException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { User } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import { AdminPlanningTestModule as AdminModule } from '../../test/helpers/admin-planning-test.module';
import { FlightBookingStatus } from '../flight-bookings/schemas/flight-booking.schema';
import { HotelBookingStatus } from '../hotel-bookings/schemas/hotel-booking.schema';
import { BookingInspectionService } from './booking-inspection.service';
import {
  BOOKING_INSPECTION_READER,
  UnavailableBookingInspectionReader,
} from './booking-inspection.reader';
import {
  AdministrativeBookingPageDto,
  InspectionBookingStatus,
  InspectionBookingType,
  ListAdministrativeBookingsDto,
} from './dto/booking-inspection.dto';

const record = (type = InspectionBookingType.FLIGHT) => ({
  id: 'booking-1',
  type,
  reference: 'REF-1',
  userId: 'user-1',
  userName: 'Account display name',
  providers: [{ id: 'provider-1', name: 'Provider display name' }],
  ...(type === InspectionBookingType.FLIGHT
    ? {
        segments: [
          {
            flightId: 'flight-1',
            providerId: 'provider-1',
            startDate: '2026-11-13T10:00:00Z',
            endDate: '2026-11-13T12:00:00Z',
          },
        ],
      }
    : {}),
  startDate:
    type === InspectionBookingType.FLIGHT
      ? '2026-11-13T10:00:00Z'
      : '2026-11-13',
  endDate:
    type === InspectionBookingType.FLIGHT
      ? '2026-11-13T12:00:00Z'
      : '2026-11-15',
  amount: 100,
  currency: 'EGP',
  status: InspectionBookingStatus.CONFIRMED,
});

function setup() {
  const reader = {
    readPage: jest.fn().mockResolvedValue({ items: [record()], total: 11 }),
  };
  return { reader, service: new BookingInspectionService(reader) };
}

describe('ACC-17 administrative booking inspection (mock read adapter)', () => {
  it('requests all types/statuses with one global page of 10 and deterministic sorting', async () => {
    const { reader, service } = setup();
    const result = await service.listBookings();
    expect(reader.readPage).toHaveBeenCalledTimes(1);
    expect(reader.readPage).toHaveBeenCalledWith({
      offset: 0,
      limit: 10,
      sort: [
        ['startDate', 'desc'],
        ['type', 'asc'],
        ['id', 'asc'],
      ],
    });
    expect(result).toEqual({
      items: [
        {
          id: 'booking-1',
          type: 'flight',
          reference: 'REF-1',
          user: { id: 'user-1', name: 'Account display name' },
          providers: [{ id: 'provider-1', name: 'Provider display name' }],
          provider: { id: 'provider-1', name: 'Provider display name' },
          segments: [
            {
              flightId: 'flight-1',
              provider: { id: 'provider-1', name: 'Provider display name' },
              dates: {
                start: '2026-11-13T10:00:00Z',
                end: '2026-11-13T12:00:00Z',
              },
            },
          ],
          dates: { start: '2026-11-13T10:00:00Z', end: '2026-11-13T12:00:00Z' },
          amount: { value: 100, currency: 'EGP' },
          status: 'confirmed',
        },
      ],
      total: 11,
      page: 1,
      pageSize: 10,
      totalPages: 2,
    });
  });

  it('passes combined filters and inclusive bounds with the global page offset', async () => {
    const { reader, service } = setup();
    await service.listBookings({
      type: 'hotel',
      status: 'cancelled',
      from: '2026-11-01',
      to: '2026-11-13',
      page: '2',
    });
    expect(reader.readPage).toHaveBeenCalledWith({
      type: 'hotel',
      status: 'cancelled',
      from: '2026-11-01',
      to: '2026-11-13',
      offset: 10,
      limit: 10,
      sort: [
        ['startDate', 'desc'],
        ['type', 'asc'],
        ['id', 'asc'],
      ],
    });
  });

  it.each(Object.values(InspectionBookingStatus))(
    'accepts workbook lifecycle status %s as a filter without implementing transitions',
    async (status) => {
      const { reader, service } = setup();
      await service.listBookings({ status });
      expect(reader.readPage).toHaveBeenCalledWith(
        expect.objectContaining({ status }),
      );
    },
  );

  it.each([
    { from: '2026-11-13' },
    { to: '2026-11-13' },
    { from: '2026-11-13', to: '2026-11-13' },
  ])('supports one-sided/equal date bounds', async (bounds) => {
    const { reader, service } = setup();
    await service.listBookings(bounds);
    expect(reader.readPage).toHaveBeenCalledWith(
      expect.objectContaining(bounds),
    );
  });

  it('preserves a combined sorted page and safe nested mapping without re-paginating each type', async () => {
    const { reader, service } = setup();
    const rows = [
      {
        ...record(InspectionBookingType.HOTEL),
        id: 'hotel-1',
        startDate: '2026-11-14',
        endDate: '2026-11-15',
      },
      record(),
    ];
    reader.readPage.mockResolvedValueOnce({ items: rows, total: 2 });
    const result = await service.listBookings();
    expect(result.items.map((item) => item.id)).toEqual([
      'hotel-1',
      'booking-1',
    ]);
    expect(result.items[0].dates).toEqual({
      start: '2026-11-14',
      end: '2026-11-15',
    });
    expect(reader.readPage).toHaveBeenCalledTimes(1);
  });

  it('excludes credentials and passenger/private data even if adapter returns extra fields', async () => {
    const { reader, service } = setup();
    reader.readPage.mockResolvedValueOnce({
      items: [
        {
          ...record(),
          passwordHash: 'synthetic-hash',
          paymentSecret: 'synthetic-secret',
          passengers: [{ passportNumber: 'synthetic-id' }],
          email: 'private@example.test',
          payment: { card: 'not-a-card' },
          user: { token: 'synthetic-token' },
        },
      ],
      total: 1,
    });
    const result = await service.listBookings();
    expect(Object.keys(result.items[0]).sort()).toEqual([
      'amount',
      'dates',
      'id',
      'provider',
      'providers',
      'reference',
      'segments',
      'status',
      'type',
      'user',
    ]);
    expect(Object.keys(result.items[0].user).sort()).toEqual(['id', 'name']);
    expect(JSON.stringify(result)).not.toContain('synthetic');
    expect(JSON.stringify(result)).not.toContain('private@example.test');
  });

  it.each([null, [], 'invalid'])(
    'rejects malformed root filters',
    async (input) => {
      const { reader, service } = setup();
      await expect(service.listBookings(input)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(reader.readPage).not.toHaveBeenCalled();
    },
  );

  it.each([
    { type: 'airline' },
    { status: 'Scheduled' },
    { type: ['flight', 'hotel'] },
    { status: null },
    { from: '2026-02-30' },
    { to: 'bad' },
    { from: '2026-11-13T00:00:00Z' },
    { from: '2026-11-14', to: '2026-11-13' },
    { from: { $ne: null } },
    { page: 0 },
    { page: -1 },
    { page: 1.5 },
    { page: '' },
    { page: true },
    { page: [1] },
    { page: '1e2' },
    { page: Number.MAX_SAFE_INTEGER },
    { page: null },
    { pageSize: 100 },
    { sort: 'amount' },
    { userId: 'not-an-ACC17-filter' },
    { $where: 'unsupported' },
  ])('rejects invalid/unsupported filters before retrieval', async (input) => {
    const { reader, service } = setup();
    await expect(service.listBookings(input)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(reader.readPage).not.toHaveBeenCalled();
  });

  it('returns zero-result and out-of-range pages using the source total', async () => {
    const { reader, service } = setup();
    reader.readPage
      .mockResolvedValueOnce({ items: [], total: 0 })
      .mockResolvedValueOnce({ items: [], total: 11 });
    expect(await service.listBookings({})).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
      totalPages: 0,
    });
    expect(await service.listBookings({ page: 3 })).toEqual({
      items: [],
      total: 11,
      page: 3,
      pageSize: 10,
      totalPages: 2,
    });
  });

  it.each([
    null,
    { items: null, total: 0 },
    { items: [record()], total: -1 },
    { items: [], total: 1.5 },
    { items: [], total: NaN },
    { items: Array(11).fill(record()), total: 11 },
    { items: [null], total: 1 },
    {
      items: [{ ...record(), userName: { passwordHash: 'rejected' } }],
      total: 1,
    },
    { items: [{ ...record(), status: 'unknown' }], total: 1 },
    { items: [{ ...record(), type: 'unknown' }], total: 1 },
    { items: [{ ...record(), amount: Infinity }], total: 1 },
    { items: [{ ...record(), amount: -1 }], total: 1 },
    { items: [{ ...record(), currency: 'bad' }], total: 1 },
    { items: [{ ...record(), startDate: '2026-11-13' }], total: 1 },
    {
      items: [
        {
          ...record(InspectionBookingType.HOTEL),
          startDate: '2026-11-13T00:00:00Z',
        },
      ],
      total: 1,
    },
  ])(
    'rejects malformed adapter projections with a generic error',
    async (result) => {
      const { reader, service } = setup();
      reader.readPage.mockResolvedValueOnce(result);
      await expect(service.listBookings()).rejects.toBeInstanceOf(
        BadGatewayException,
      );
    },
  );

  it('preserves zero amounts without fetching payment credentials', async () => {
    const { reader, service } = setup();
    reader.readPage.mockResolvedValueOnce({
      items: [{ ...record(), amount: 0 }],
      total: 1,
    });
    expect((await service.listBookings()).items[0].amount.value).toBe(0);
  });

  it('does not fabricate a confirmation reference for pending bookings', async () => {
    const { reader, service } = setup();
    reader.readPage.mockResolvedValueOnce({
      items: [
        {
          ...record(),
          status: InspectionBookingStatus.PENDING_PAYMENT,
          reference: null,
        },
      ],
      total: 1,
    });
    expect((await service.listBookings()).items[0].reference).toBeNull();
  });

  it('fails explicitly when owner retrieval is missing and redacts source errors', async () => {
    const blocked = new BookingInspectionService(
      new UnavailableBookingInspectionReader(),
    );
    await expect(blocked.listBookings()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    const { reader, service } = setup();
    reader.readPage.mockRejectedValueOnce(
      new Error('synthetic-private-source-details'),
    );
    await expect(service.listBookings()).rejects.toThrow(
      'Booking read dependency failed',
    );
  });

  it('matches both real owner lowercase status enums without importing their services', () => {
    expect(Object.values(InspectionBookingStatus)).toEqual(
      Object.values(FlightBookingStatus),
    );
    expect(Object.values(InspectionBookingStatus)).toEqual(
      Object.values(HotelBookingStatus),
    );
  });

  it.each(Object.values(InspectionBookingStatus))(
    'maps persisted lowercase %s safely',
    async (status) => {
      const { reader, service } = setup();
      reader.readPage.mockResolvedValueOnce({
        items: [{ ...record(), status }],
        total: 1,
      });
      expect((await service.listBookings()).items[0].status).toBe(status);
    },
  );

  it('preserves different airlines and dates for outbound/return without leaking segment extras', async () => {
    const { reader, service } = setup();
    reader.readPage.mockResolvedValueOnce({
      items: [
        {
          ...record(),
          providers: [
            {
              id: 'provider-1',
              name: 'Outbound airline',
              secret: 'private-provider',
            },
            { id: 'provider-2', name: 'Return airline' },
          ],
          endDate: '2026-11-20T14:00:00Z',
          segments: [
            {
              flightId: 'outbound',
              providerId: 'provider-1',
              startDate: '2026-11-13T10:00:00Z',
              endDate: '2026-11-13T12:00:00Z',
              passengers: ['private-passenger'],
            },
            {
              flightId: 'return',
              providerId: 'provider-2',
              startDate: '2026-11-20T12:00:00Z',
              endDate: '2026-11-20T14:00:00Z',
              paymentId: 'private-payment',
            },
          ],
        },
      ],
      total: 1,
    });
    const item = (await service.listBookings()).items[0];
    expect(item.providers.map((p) => p.id)).toEqual([
      'provider-1',
      'provider-2',
    ]);
    expect(item.segments!.map((s) => s.provider.id)).toEqual([
      'provider-1',
      'provider-2',
    ]);
    expect(item.dates.end).toBe('2026-11-20T14:00:00Z');
    expect(JSON.stringify(item)).not.toContain('private-');
    expect(item.provider).toEqual(item.providers[0]);
  });

  it('deduplicates nothing silently: a shared-airline return uses one provider and two segments', async () => {
    const { reader, service } = setup();
    const base = record();
    reader.readPage.mockResolvedValueOnce({
      items: [
        {
          ...base,
          endDate: '2026-11-14T12:00:00Z',
          segments: [
            ...base.segments!,
            {
              flightId: 'return',
              providerId: 'provider-1',
              startDate: '2026-11-14T10:00:00Z',
              endDate: '2026-11-14T12:00:00Z',
            },
          ],
        },
      ],
      total: 1,
    });
    const item = (await service.listBookings()).items[0];
    expect(item.providers).toHaveLength(1);
    expect(item.segments).toHaveLength(2);
  });

  it.each([
    { providers: [] },
    { providers: [{ id: 'x', name: '' }] },
    {
      providers: [
        { id: 'provider-1', name: 'A' },
        { id: 'provider-1', name: 'B' },
      ],
    },
    { segments: [] },
    { segments: undefined },
    {
      segments: [
        {
          flightId: 'x',
          providerId: 'missing',
          startDate: '2026-11-13T10:00:00Z',
          endDate: '2026-11-13T12:00:00Z',
        },
      ],
    },
    {
      segments: [
        {
          flightId: 'x',
          providerId: 'provider-1',
          startDate: '2026-11-13',
          endDate: '2026-11-13',
        },
      ],
    },
    { endDate: '2026-11-13T09:00:00Z' },
    {
      segments: [
        {
          flightId: 'x',
          providerId: 'provider-1',
          startDate: '2026-11-13T10:00:00Z',
          endDate: '2026-11-13T11:00:00Z',
        },
      ],
    },
    { status: 'Confirmed' },
  ])(
    'rejects incomplete or incompatible normalized flight projections',
    async (override) => {
      const { reader, service } = setup();
      reader.readPage.mockResolvedValueOnce({
        items: [{ ...record(), ...override }],
        total: 1,
      });
      await expect(service.listBookings()).rejects.toBeInstanceOf(
        BadGatewayException,
      );
    },
  );
  it('requires exactly one hotel and omits flight segments for hotel responses', async () => {
    const { reader, service } = setup();
    reader.readPage.mockResolvedValueOnce({
      items: [record(InspectionBookingType.HOTEL)],
      total: 1,
    });
    expect((await service.listBookings()).items[0]).not.toHaveProperty(
      'segments',
    );
    reader.readPage.mockResolvedValueOnce({
      items: [
        {
          ...record(InspectionBookingType.HOTEL),
          providers: [
            { id: 'a', name: 'A' },
            { id: 'b', name: 'B' },
          ],
        },
      ],
      total: 1,
    });
    await expect(service.listBookings()).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('compiles the blocked default adapter and safe Swagger models without exposing paths', async () => {
    const module = await Test.createTestingModule({ imports: [AdminModule] })
      .overrideProvider(UsersService)
      .useValue({})
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .compile();
    try {
      expect(module.get(BOOKING_INSPECTION_READER)).toBeInstanceOf(
        UnavailableBookingInspectionReader,
      );
      await expect(
        module.get(BookingInspectionService).listBookings(),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      const app = module.createNestApplication();
      try {
        const doc = SwaggerModule.createDocument(
          app,
          new DocumentBuilder()
            .setTitle('ACC-17 offline')
            .setVersion('1')
            .build(),
          {
            extraModels: [
              ListAdministrativeBookingsDto,
              AdministrativeBookingPageDto,
            ],
          },
        );
        expect(doc.paths).toEqual({});
        const model = doc.components?.schemas?.AdministrativeBookingDto;
        if (!model || !('properties' in model))
          throw new Error('Missing response schema');
        expect(Object.keys(model.properties ?? {}).sort()).toEqual([
          'amount',
          'dates',
          'id',
          'provider',
          'providers',
          'reference',
          'segments',
          'status',
          'type',
          'user',
        ]);
        expect(JSON.stringify(doc)).not.toContain('passwordHash');
      } finally {
        await app.close();
      }
    } finally {
      await module.close();
    }
  });
});
