import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, PipelineStage, Types } from 'mongoose';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { HotelBooking } from '../hotel-bookings/schemas/hotel-booking.schema';
import { User } from '../users/schemas/user.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import { Hotel } from '../hotels/schemas/hotel.schema';
import type {
  BookingInspectionReader,
  BookingInspectionReadRequest,
  BookingInspectionRecord,
} from './booking-inspection.reader';
import {
  InspectionBookingStatus,
  InspectionBookingType,
} from './dto/booking-inspection.dto';

const statusLabels: Record<string, InspectionBookingStatus> = {
  pending_payment: InspectionBookingStatus.PENDING_PAYMENT,
  confirmed: InspectionBookingStatus.CONFIRMED,
  completed: InspectionBookingStatus.COMPLETED,
  expired: InspectionBookingStatus.EXPIRED,
  cancelled: InspectionBookingStatus.CANCELLED,
};

/** One server-side union, sort and facet; no independently paginated concatenation. */
@Injectable()
export class MongoBookingInspectionReader implements BookingInspectionReader {
  constructor(
    @InjectModel(FlightBooking.name)
    private readonly flights: Model<FlightBooking>,
    @InjectModel(HotelBooking.name)
    private readonly hotels: Model<HotelBooking>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Airline.name) private readonly airlines: Model<Airline>,
    @InjectModel(Hotel.name) private readonly providers: Model<Hotel>,
  ) {}

  private branch(
    type: InspectionBookingType,
    request: BookingInspectionReadRequest,
  ): PipelineStage[] {
    const flight = type === InspectionBookingType.FLIGHT;
    const status = Object.entries(statusLabels).find(
      ([, label]) => label === request.status,
    )?.[0];
    const dateBounds = {
      ...(request.from
        ? { $gte: new Date(`${request.from}T00:00:00.000Z`) }
        : {}),
      ...(request.to
        ? {
            $lt: new Date(
              new Date(`${request.to}T00:00:00.000Z`).getTime() + 86400000,
            ),
          }
        : {}),
    };
    const segment = request.flightId
      ? {
          $arrayElemAt: [
            {
              $filter: {
                input: '$segments',
                as: 'segment',
                cond: {
                  $eq: [
                    '$$segment.flightId',
                    new Types.ObjectId(request.flightId),
                  ],
                },
              },
            },
            0,
          ],
        }
      : { $arrayElemAt: ['$segments', 0] };
    return [
      {
        $match: {
          ...(status ? { status } : {}),
          ...(request.providerId
            ? {
                [flight ? 'segments.airlineId' : 'hotelId']: new Types.ObjectId(
                  request.providerId,
                ),
              }
            : {}),
          ...(request.flightId
            ? { 'segments.flightId': new Types.ObjectId(request.flightId) }
            : {}),
          ...(Object.keys(dateBounds).length
            ? request.flightId
              ? {
                  segments: {
                    $elemMatch: {
                      flightId: new Types.ObjectId(request.flightId),
                      departureAtUtc: dateBounds,
                    },
                  },
                }
              : {
                  [flight ? 'segments.0.departureAtUtc' : 'checkIn']:
                    dateBounds,
                }
            : {}),
        },
      },
      {
        $project: {
          _id: 0,
          id: { $toString: '$_id' },
          type: { $literal: type },
          reference: { $ifNull: ['$bookingReference', null] },
          userId: 1,
          providerId: flight
            ? { $getField: { field: 'airlineId', input: segment } }
            : '$hotelId',
          startAt: flight
            ? { $getField: { field: 'departureAtUtc', input: segment } }
            : '$checkIn',
          endAt: flight
            ? request.flightId
              ? { $getField: { field: 'arrivalAtUtc', input: segment } }
              : '$finalArrivalAtUtc'
            : '$checkOut',
          amount: '$totalPrice',
          currency: 1,
          status: 1,
        },
      },
    ];
  }

  async readPage(
    request: BookingInspectionReadRequest,
  ): Promise<{ items: BookingInspectionRecord[]; total: number }> {
    const onlyHotel = request.type === InspectionBookingType.HOTEL;
    const model = onlyHotel ? this.hotels : this.flights;
    const pipeline: PipelineStage[] = this.branch(
      onlyHotel ? InspectionBookingType.HOTEL : InspectionBookingType.FLIGHT,
      request,
    );
    if (!request.type) {
      pipeline.push({
        $unionWith: {
          coll: this.hotels.collection.name,
          pipeline: this.branch(
            InspectionBookingType.HOTEL,
            request,
          ) as Exclude<
            PipelineStage,
            PipelineStage.Out | PipelineStage.Merge
          >[],
        },
      });
    }
    pipeline.push({
      $facet: {
        count: [{ $count: 'total' }],
        items: [
          { $sort: { startAt: -1, type: 1, id: 1 } },
          { $skip: request.offset },
          { $limit: request.limit },
          {
            $lookup: {
              from: this.users.collection.name,
              localField: 'userId',
              foreignField: '_id',
              pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
              as: 'account',
            },
          },
          {
            $lookup: {
              from: this.airlines.collection.name,
              localField: 'providerId',
              foreignField: '_id',
              pipeline: [{ $project: { name: 1 } }],
              as: 'airline',
            },
          },
          {
            $lookup: {
              from: this.providers.collection.name,
              localField: 'providerId',
              foreignField: '_id',
              pipeline: [{ $project: { name: 1 } }],
              as: 'hotel',
            },
          },
          {
            $project: {
              id: 1,
              type: 1,
              reference: 1,
              amount: 1,
              currency: 1,
              status: 1,
              userId: { $toString: '$userId' },
              providerId: { $toString: '$providerId' },
              userName: {
                $trim: {
                  input: {
                    $concat: [
                      {
                        $ifNull: [
                          { $arrayElemAt: ['$account.firstName', 0] },
                          'Unavailable user',
                        ],
                      },
                      ' ',
                      {
                        $ifNull: [
                          { $arrayElemAt: ['$account.lastName', 0] },
                          '',
                        ],
                      },
                    ],
                  },
                },
              },
              providerName: {
                $ifNull: [
                  {
                    $arrayElemAt: [
                      {
                        $cond: [
                          { $eq: ['$type', 'flight'] },
                          '$airline.name',
                          '$hotel.name',
                        ],
                      },
                      0,
                    ],
                  },
                  'Unavailable provider',
                ],
              },
              startDate: {
                $dateToString: {
                  date: '$startAt',
                  format: {
                    $cond: [
                      { $eq: ['$type', 'hotel'] },
                      '%Y-%m-%d',
                      '%Y-%m-%dT%H:%M:%S.%LZ',
                    ],
                  },
                  timezone: '+00:00',
                },
              },
              endDate: {
                $dateToString: {
                  date: '$endAt',
                  format: {
                    $cond: [
                      { $eq: ['$type', 'hotel'] },
                      '%Y-%m-%d',
                      '%Y-%m-%dT%H:%M:%S.%LZ',
                    ],
                  },
                  timezone: '+00:00',
                },
              },
            },
          },
        ],
      },
    });
    const [result] = await model
      .aggregate<{
        items: Array<
          Omit<BookingInspectionRecord, 'status'> & { status: string }
        >;
        count: Array<{ total: number }>;
      }>(pipeline)
      .exec();
    return {
      items: (result?.items ?? []).map((row) => ({
        ...row,
        status:
          statusLabels[row.status] ?? (row.status as InspectionBookingStatus),
      })),
      total: result?.count[0]?.total ?? 0,
    };
  }
}
