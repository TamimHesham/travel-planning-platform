import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtCookieAuthGuard } from '../auth/guards/jwt-cookie-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/jwt-cookie-auth.guard';
import { CreateHotelBookingDto } from './dto/create-hotel-booking.dto';
import { HotelBookingsService } from './hotel-bookings.service';

@ApiTags('Hotel bookings')
@Controller('hotel-bookings')
export class HotelBookingsController {
  constructor(private readonly hotelBookingsService: HotelBookingsService) {}

  @Post()
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Create one reservation and atomically hold all selected rooms for 10 minutes' })
  @ApiCreatedResponse({ description: 'Pending-payment reservation with per-room allocations and booking-time price snapshots' })
  create(@Req() request: AuthenticatedRequest, @Body() dto: CreateHotelBookingDto) {
    return this.hotelBookingsService.createHold(request.user.id, dto);
  }

  @Get()
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'List the authenticated traveler’s reservations grouped by Upcoming, Past, and Cancelled' })
  listMine(@Req() request: AuthenticatedRequest, @Query('page') page = '1') {
    return this.hotelBookingsService.listMine(request.user.id, Number(page));
  }

  @Get('availability/:roomId')
  @ApiOperation({ summary: 'Check a room against provider blocks, active holds, and confirmed reservations' })
  @ApiQuery({ name: 'from', required: true, example: '2026-12-20', description: 'Check-in date (inclusive)' })
  @ApiQuery({ name: 'to', required: true, example: '2026-12-23', description: 'Check-out date (exclusive)' })
  availability(@Param('roomId') roomId: string, @Query('from') from: string, @Query('to') to: string) {
    return this.hotelBookingsService.availability(roomId, from, to);
  }

  @Get(':bookingId/cancellation-quote')
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Preview the policy-based refund before confirming reservation cancellation' })
  cancellationQuote(@Req() request: AuthenticatedRequest, @Param('bookingId') bookingId: string) {
    return this.hotelBookingsService.cancellationQuote(request.user.id, bookingId);
  }

  @Get(':bookingId')
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Get a reservation owned by the authenticated traveler' })
  getMine(@Req() request: AuthenticatedRequest, @Param('bookingId') bookingId: string) {
    return this.hotelBookingsService.getMine(request.user.id, bookingId);
  }

  @Post(':bookingId/cancel')
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Cancel the entire confirmed reservation before check-in' })
  cancel(@Req() request: AuthenticatedRequest, @Param('bookingId') bookingId: string) {
    return this.hotelBookingsService.cancel(request.user.id, bookingId);
  }
}
