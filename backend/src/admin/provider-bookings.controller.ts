import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Connection } from 'mongoose';
import { Types } from 'mongoose';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/schemas/user.schema';
import { FlightsService } from '../flights/flights.service';
import { BookingInspectionService } from './booking-inspection.service';
import {
  AdministrativeBookingPageDto,
  InspectionBookingType,
  ListAdministrativeBookingsDto,
} from './dto/booking-inspection.dto';

type ProviderRequest = {
  user: {
    userId: string;
    role: UserRole;
    assignedProviderId?: string | null;
    airlineId?: string | null;
  };
};

@ApiTags('Provider booking inspection')
@ApiCookieAuth('access_token')
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProviderBookingsController {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly inspection: BookingInspectionService,
    private readonly flightsService: FlightsService,
  ) {}

  @Get('hotels/:id/reservations')
  @Roles(UserRole.ADMIN, UserRole.HOTEL_MODERATOR)
  @ApiOkResponse({ type: AdministrativeBookingPageDto })
  async hotelReservations(
    @Param('id') id: string,
    @Query() query: ListAdministrativeBookingsDto,
    @Req() req: ProviderRequest,
  ) {
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestException('Invalid hotel ID');
    const hotel = await this.connection
      .collection('hotels')
      .findOne(
        { _id: new Types.ObjectId(id) },
        { projection: { moderatorId: 1 } },
      );
    if (!hotel) throw new NotFoundException('Hotel not found');
    if (
      req.user.role !== UserRole.ADMIN &&
      (req.user.assignedProviderId
        ? req.user.assignedProviderId !== id
        : String(hotel.moderatorId) !== req.user.userId)
    )
      throw new ForbiddenException('You are not assigned to this hotel');
    return this.inspection.listBookings(query, {
      type: InspectionBookingType.HOTEL,
      providerId: id,
    });
  }

  @Get('flights/:id/bookings')
  @Roles(UserRole.ADMIN, UserRole.AIRLINE_MODERATOR)
  @ApiOperation({ summary: 'Inspect flight bookings; airline moderators receive the FLT-29 passenger report' })
  @ApiOkResponse({ description: 'Administrative summary for admins; detailed passenger and remaining-seat report for the assigned airline moderator' })
  async flightBookings(
    @Param('id') id: string,
    @Query() query: ListAdministrativeBookingsDto,
    @Req() req: ProviderRequest,
  ) {
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestException('Invalid flight ID');
    const flight = await this.connection
      .collection('flights')
      .findOne(
        { _id: new Types.ObjectId(id) },
        { projection: { airlineId: 1 } },
      );
    if (!flight) throw new NotFoundException('Flight not found');
    const airlineId = String(flight.airlineId);
    if (
      req.user.role !== UserRole.ADMIN &&
      (req.user.assignedProviderId ?? req.user.airlineId) !== airlineId
    )
      throw new ForbiddenException('You are not assigned to this airline');
    if (req.user.role === UserRole.AIRLINE_MODERATOR) {
      return this.flightsService.getBookingReport(
        id,
        req.user.assignedProviderId ?? req.user.airlineId ?? '',
        query.page,
      );
    }
    return this.inspection.listBookings(query, {
      type: InspectionBookingType.FLIGHT,
      providerId: airlineId,
      flightId: id,
    });
  }
}
