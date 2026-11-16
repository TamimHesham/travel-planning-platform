import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  InspectionBookingStatus,
  InspectionBookingType,
} from './dto/booking-inspection.dto';

export const BOOKING_INSPECTION_READER = Symbol('Task8BookingInspectionReader');

// ACC-17 normalized read projection, not a booking persistence schema.
export interface BookingInspectionRecord {
  id: string;
  type: InspectionBookingType;
  reference: string | null;
  userId: string;
  userName: string;
  providers: readonly { id: string; name: string }[];
  // Flight only: preserve ordered outbound/return segments and each airline.
  segments?: readonly {
    flightId: string;
    providerId: string;
    startDate: string;
    endDate: string;
  }[];
  startDate: string;
  endDate: string;
  amount: number;
  currency: string;
  status: InspectionBookingStatus;
}

export interface BookingInspectionReadRequest {
  type?: InspectionBookingType;
  status?: InspectionBookingStatus;
  from?: string;
  to?: string;
  offset: number;
  limit: 10;
  sort: readonly [
    readonly ['startDate', 'desc'],
    readonly ['type', 'asc'],
    readonly ['id', 'asc'],
  ];
}

// PROPOSED CONTRACT ONLY: no compatible Member 4 API currently exists.
// No status refresh, expiry/completion sweep, writes or booking-module startup
// may occur on the read path. Currency and persisted statuses are authoritative.
// The future Task 8 adapter must consume Member 4's owner read APIs and return
// ONE globally filtered/sorted/paginated flight+hotel page, never concatenate
// two independently paginated pages or fetch all bookings into memory.
export interface BookingInspectionReader {
  readPage(
    request: BookingInspectionReadRequest,
  ): Promise<{ items: readonly BookingInspectionRecord[]; total: number }>;
}

@Injectable()
export class UnavailableBookingInspectionReader implements BookingInspectionReader {
  async readPage(_request: BookingInspectionReadRequest): Promise<never> {
    throw new ServiceUnavailableException(
      'ACC-17 retrieval is blocked pending Member 4 booking read interfaces',
    );
  }
}
