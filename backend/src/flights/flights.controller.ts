import {
  Body,
  Controller,
  Delete,
  DefaultValuePipe,
  Header,
  ParseIntPipe,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';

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
export class FlightsController {
  constructor(
    private readonly flightsService: FlightsService,
  ) {}

  @Get('search')
  search(@Query() searchDto: SearchFlightsDto) {
    return this.flightsService.search(searchDto);
  }

  @Get('reports/bookings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  getBookingReport(
    @Req() request: AuthenticatedRequest,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to an airline',
      );
    }

    return this.flightsService.getBookingReport(request.user.airlineId, page);
  }

  @Get('reports/bookings.csv')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  getBookingReportCsv(
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) {
      throw new ForbiddenException(
        'Moderator is not assigned to an airline',
      );
    }

    return this.flightsService.getBookingReportCsv(request.user.airlineId);
  }

  @Get(':flightId/passengers')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  getFlightPassengers(
    @Param('flightId') flightId: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) throw new ForbiddenException('Moderator is not assigned to an airline');
    return this.flightsService.getFlightPassengerReport(flightId, request.user.airlineId, page);
  }

  @Get(':flightId/passengers.csv')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="passengers.csv"')
  getFlightPassengersCsv(
    @Param('flightId') flightId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!request.user.airlineId) throw new ForbiddenException('Moderator is not assigned to an airline');
    return this.flightsService.getFlightPassengerCsv(flightId, request.user.airlineId);
  }

  @Get(':flightId')
  findDetails(@Param('flightId') flightId: string) {
    return this.flightsService.findDetails(flightId);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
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

  @Get(':flightId/cabins')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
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
