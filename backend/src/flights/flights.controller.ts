import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiProduces, ApiQuery, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/schemas/user.schema';
import { CreateFlightDto } from './dto/create-flight.dto';
import { UpdateFlightDto } from './dto/update-flight.dto';
import { SearchFlightsDto } from './dto/search-flights.dto';
import {
  CreateCabinInventoryDto,
  UpdateCabinInventoryDto,
} from './dto/cabin-inventory.dto';
import { FlightsService } from './flights.service';

interface AuthenticatedRequest extends Request {
  user: {
    sub: string;
    role: string;
    airlineId: string | null;
  };
}

@Controller('flights')
@ApiTags('Flights')
export class FlightsController {
  constructor(
    private readonly flightsService: FlightsService,
  ) {}

  @Get('search')
  @ApiOperation({ summary: 'Search scheduled flights by route and date' })
  @ApiQuery({ name: 'departureAirportCode', example: 'CAI', required: true })
  @ApiQuery({ name: 'arrivalAirportCode', example: 'LHR', required: true })
  @ApiQuery({ name: 'departureDate', example: '2026-12-15', required: true })
  @ApiQuery({ name: 'tripType', enum: ['one_way', 'round_trip'], required: false })
  @ApiQuery({ name: 'returnDate', example: '2026-12-22', required: false })
  @ApiQuery({ name: 'cabin', enum: ['economy', 'premium_economy', 'business', 'first'], required: false })
  @ApiQuery({ name: 'adults', type: Number, required: false })
  @ApiQuery({ name: 'children', type: Number, required: false })
  @ApiQuery({ name: 'infants', type: Number, required: false })
  @ApiQuery({ name: 'minPrice', type: Number, required: false })
  @ApiQuery({ name: 'maxPrice', type: Number, required: false })
  @ApiQuery({ name: 'sortBy', enum: ['price', 'duration', 'departure'], required: false })
  @ApiQuery({ name: 'sortOrder', enum: ['asc', 'desc'], required: false })
  search(@Query() searchDto: SearchFlightsDto) {
    return this.flightsService.search(searchDto);
  }

  @Get('reports/bookings/:flightId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  getBookingReport(
    @Param('flightId') flightId: string,
    @Query('page') page: string,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to an airline',
      );
    }

    return this.flightsService.getBookingReport(
      flightId,
      request.user.airlineId,
      Number(page) || 1,
    );
  }

  @Get('reports/bookings/:flightId.csv')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Download a flight passenger report as CSV' })
  @ApiProduces('text/csv')
  @ApiOkResponse({
    description: 'CSV passenger report',
    content: { 'text/csv': { schema: { type: 'string' } } },
  })
  getBookingReportCsv(
    @Param('flightId') flightId: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to an airline',
      );
    }

    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="flight-${flightId}-passengers.csv"`,
    );
    return this.flightsService.getBookingReportCsv(
      flightId,
      request.user.airlineId,
    );
  }

  @Get(':flightId/passengers/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Export an owned flight passenger list as CSV' })
  @ApiProduces('text/csv')
  getPassengerExport(
    @Param('flightId') flightId: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException('Moderator is not assigned to an airline');
    }
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="flight-${flightId}-passengers.csv"`,
    );
    return this.flightsService.getBookingReportCsv(
      flightId,
      request.user.airlineId,
    );
  }

  @Get(':flightId')
  findDetails(@Param('flightId') flightId: string) {
    return this.flightsService.findDetails(flightId);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  create(
    @Body() createFlightDto: CreateFlightDto,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to an airline',
      );
    }

    return this.flightsService.create(
      request.user.airlineId,
      createFlightDto,
    );
  }

  @Patch(':flightId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  update(
    @Param('flightId') flightId: string,
    @Body() updateFlightDto: UpdateFlightDto,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to an airline',
      );
    }

    return this.flightsService.update(
      flightId,
      request.user.airlineId,
      updateFlightDto,
    );
  }

  @Patch(':flightId/cancel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  cancel(
    @Param('flightId') flightId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to an airline',
      );
    }

    return this.flightsService.cancel(
      flightId,
      request.user.airlineId,
    );
  }

  @Post(':flightId/cancel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Cancel an owned scheduled flight' })
  cancelPost(
    @Param('flightId') flightId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException('Moderator is not assigned to an airline');
    }
    return this.flightsService.cancel(flightId, request.user.airlineId);
  }

  @Get(':flightId/cabins')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  findCabins(
    @Param('flightId') flightId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to an airline',
      );
    }

    return this.flightsService.findCabins(
      flightId,
      request.user.airlineId,
    );
  }

  @Post(':flightId/cabins')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  addCabin(
    @Param('flightId') flightId: string,
    @Body() createCabinDto: CreateCabinInventoryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to an airline',
      );
    }

    return this.flightsService.addCabin(
      flightId,
      request.user.airlineId,
      createCabinDto,
    );
  }

  @Patch(':flightId/cabins/:category')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  updateCabin(
    @Param('flightId') flightId: string,
    @Param('category') category: string,
    @Body() updateCabinDto: UpdateCabinInventoryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to an airline',
      );
    }

    return this.flightsService.updateCabin(
      flightId,
      category,
      request.user.airlineId,
      updateCabinDto,
    );
  }

  @Delete(':flightId/cabins/:category')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  removeCabin(
    @Param('flightId') flightId: string,
    @Param('category') category: string,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to an airline',
      );
    }

    return this.flightsService.removeCabin(
      flightId,
      category,
      request.user.airlineId,
    );
  }
}
