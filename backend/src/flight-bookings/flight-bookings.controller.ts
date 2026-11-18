import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiParam, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtCookieAuthGuard } from '../auth/guards/jwt-cookie-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/jwt-cookie-auth.guard';
import { CreateFlightBookingDto } from './dto/create-flight-booking.dto';
import { FlightBookingsService } from './flight-bookings.service';

@ApiTags('Flight bookings')
@Controller('flight-bookings')
export class FlightBookingsController {
  constructor(private readonly flightBookingsService: FlightBookingsService) {}

  @Post('hold')
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Atomically hold seats for 10 minutes and create a pending-payment booking' })
  @ApiCreatedResponse({ description: 'Pending booking with one or two flight segments and a 10-minute hold' })
  hold(@Req() request: AuthenticatedRequest, @Body() dto: CreateFlightBookingDto) {
    return this.flightBookingsService.createHold(request.user.id, dto);
  }

  @Post()
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Create a booking and temporary inventory hold' })
  @ApiCreatedResponse({ description: 'One-way or round-trip pending-payment booking' })
  create(@Req() request: AuthenticatedRequest, @Body() dto: CreateFlightBookingDto) {
    return this.flightBookingsService.create(request.user.id, dto);
  }

  @Get()
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'List the authenticated traveler’s bookings grouped by Upcoming, Past, and Cancelled' })
  listMine(@Req() request: AuthenticatedRequest, @Query('page') page = '1') {
    return this.flightBookingsService.listMine(request.user.id, Number(page));
  }

  @Get('availability/:flightId/:cabinCategory')
  @ApiOperation({ summary: 'Read capacity remaining after booked seats and unexpired holds' })
  @ApiParam({ name: 'flightId' })
  availability(@Param('flightId') flightId: string, @Param('cabinCategory') cabinCategory: string) {
    return this.flightBookingsService.availability(flightId, cabinCategory);
  }

  @Get(':bookingId/e-ticket')
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Download a confirmed flight booking e-ticket as a PDF' })
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'PDF e-ticket', schema: { type: 'string', format: 'binary' } })
  async eTicket(@Req() request: AuthenticatedRequest, @Param('bookingId') bookingId: string, @Res() response: Response) {
    const ticket = await this.flightBookingsService.getETicket(request.user.id, bookingId);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="${ticket.fileName}"`);
    response.send(ticket.buffer);
  }

  @Get(':bookingId/cancellation-quote')
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Preview the policy-based refund before confirming cancellation' })
  cancellationQuote(@Req() request: AuthenticatedRequest, @Param('bookingId') bookingId: string) {
    return this.flightBookingsService.cancellationQuote(request.user.id, bookingId);
  }

  @Get(':bookingId')
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Get a booking owned by the authenticated traveler' })
  getMine(@Req() request: AuthenticatedRequest, @Param('bookingId') bookingId: string) {
    return this.flightBookingsService.getMine(request.user.id, bookingId);
  }

  @Post(':bookingId/cancel')
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Cancel a confirmed booking before departure and return refund details' })
  cancel(@Req() request: AuthenticatedRequest, @Param('bookingId') bookingId: string) {
    return this.flightBookingsService.cancel(request.user.id, bookingId);
  }
}
