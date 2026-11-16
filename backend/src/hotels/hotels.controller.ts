import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { BlockRoomPeriodDto } from './dto/block-room-period.dto';
import { SetBookablePeriodsDto } from './dto/set-bookable-periods.dto';
import { CreateHotelDto } from './dto/create-hotel.dto';
import { CreateRoomDto } from './dto/create-room.dto';
import { HotelReviewsQueryDto } from './dto/hotel-reviews-query.dto';
import {
  HotelDetailsQueryDto,
  HotelAvailabilityQueryDto,
  SearchHotelsDto,
} from './dto/search-hotels.dto';
import { UnblockRoomPeriodDto } from './dto/unblock-room-period.dto';
import { UpdateHotelDto } from './dto/update-hotel.dto';
import { UpdateRoomDto } from './dto/update-room.dto';
import {
  HotelsAuthGuard,
} from './hotels-auth.guard';
import type { HotelAuthenticatedRequest } from './hotels-auth.guard';
import { HotelsService } from './hotels.service';

@ApiTags('Hotels')
@Controller('hotels')
export class HotelsController {
  constructor(private readonly hotelsService: HotelsService) {}

  @Get()
  @ApiOperation({ summary: 'Search and filter active hotels' })
  searchHotels(@Query() query: SearchHotelsDto) {
    return this.hotelsService.searchHotels(query);
  }

  @Get('moderator/assigned')
  @UseGuards(HotelsAuthGuard)
  @ApiBearerAuth()
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'List hotels assigned to the signed-in moderator' })
  listAssignedHotels(@Req() request: HotelAuthenticatedRequest) {
    return this.hotelsService.listAssignedHotels(request.user);
  }

  @Get(':hotelId/availability')
  @ApiOperation({ summary: 'Find rooms available for a date range and guests' })
  getAvailableRooms(
    @Param('hotelId') hotelId: string,
    @Query() query: HotelAvailabilityQueryDto,
  ) {
    return this.hotelsService.getAvailableRooms(hotelId, query);
  }

  @Get(':hotelId/reviews')
  @ApiOperation({
    summary: "List a hotel's ratings and reviews, newest first",
  })
  getHotelReviews(
    @Param('hotelId') hotelId: string,
    @Query() query: HotelReviewsQueryDto,
  ) {
    return this.hotelsService.getHotelReviews(hotelId, query);
  }

  @Get(':hotelId')
  @ApiOperation({ summary: 'Get an active hotel and its active rooms' })
  getHotel(
    @Param('hotelId') hotelId: string,
    @Query() query: HotelDetailsQueryDto,
  ) {
    return this.hotelsService.getHotel(hotelId, query);
  }

  @Post()
  @UseGuards(HotelsAuthGuard)
  @ApiBearerAuth()
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Create a hotel and assign its moderator (administrator only)',
  })
  createHotel(
    @Body() dto: CreateHotelDto,
    @Req() request: HotelAuthenticatedRequest,
  ) {
    return this.hotelsService.createHotel(dto, request.user);
  }

  @Patch(':hotelId')
  @UseGuards(HotelsAuthGuard)
  @ApiBearerAuth()
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Update a hotel assigned to the signed-in user' })
  updateHotel(
    @Param('hotelId') hotelId: string,
    @Body() dto: UpdateHotelDto,
    @Req() request: HotelAuthenticatedRequest,
  ) {
    return this.hotelsService.updateHotel(hotelId, dto, request.user);
  }

  @Post(':hotelId/rooms')
  @UseGuards(HotelsAuthGuard)
  @ApiBearerAuth()
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Add a room to an assigned hotel' })
  createRoom(
    @Param('hotelId') hotelId: string,
    @Body() dto: CreateRoomDto,
    @Req() request: HotelAuthenticatedRequest,
  ) {
    return this.hotelsService.createRoom(hotelId, dto, request.user);
  }

  @Post(':hotelId/rooms/:roomId/bookable-periods')
  @UseGuards(HotelsAuthGuard)
  @ApiBearerAuth()
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Set non-overlapping date ranges when a room can be booked',
  })
  setRoomBookablePeriods(
    @Param('hotelId') hotelId: string,
    @Param('roomId') roomId: string,
    @Body() dto: SetBookablePeriodsDto,
    @Req() request: HotelAuthenticatedRequest,
  ) {
    return this.hotelsService.setRoomBookablePeriods(
      hotelId,
      roomId,
      dto,
      request.user,
    );
  }

  @Patch(':hotelId/rooms/:roomId')
  @UseGuards(HotelsAuthGuard)
  @ApiBearerAuth()
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Update a room in an assigned hotel' })
  updateRoom(
    @Param('hotelId') hotelId: string,
    @Param('roomId') roomId: string,
    @Body() dto: UpdateRoomDto,
    @Req() request: HotelAuthenticatedRequest,
  ) {
    return this.hotelsService.updateRoom(
      hotelId,
      roomId,
      dto,
      request.user,
    );
  }

  @Delete(':hotelId/rooms/:roomId')
  @UseGuards(HotelsAuthGuard)
  @ApiBearerAuth()
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Deactivate a room without deleting booking history',
  })
  deactivateRoom(
    @Param('hotelId') hotelId: string,
    @Param('roomId') roomId: string,
    @Req() request: HotelAuthenticatedRequest,
  ) {
    return this.hotelsService.deactivateRoom(
      hotelId,
      roomId,
      request.user,
    );
  }

  @Post(':hotelId/rooms/:roomId/blocked-periods')
  @UseGuards(HotelsAuthGuard)
  @ApiBearerAuth()
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Block a room date range; checkout is exclusive',
  })
  blockRoomPeriod(
    @Param('hotelId') hotelId: string,
    @Param('roomId') roomId: string,
    @Body() dto: BlockRoomPeriodDto,
    @Req() request: HotelAuthenticatedRequest,
  ) {
    return this.hotelsService.blockRoomPeriod(
      hotelId,
      roomId,
      dto,
      request.user,
    );
  }

  @Delete(':hotelId/rooms/:roomId/blocked-periods')
  @UseGuards(HotelsAuthGuard)
  @ApiBearerAuth()
  @ApiCookieAuth('access_token')
  @ApiQuery({ name: 'startDate', required: true, format: 'date' })
  @ApiQuery({ name: 'endDate', required: true, format: 'date' })
  @ApiOperation({ summary: 'Remove an exact blocked room date range' })
  unblockRoomPeriod(
    @Param('hotelId') hotelId: string,
    @Param('roomId') roomId: string,
    @Query() query: UnblockRoomPeriodDto,
    @Req() request: HotelAuthenticatedRequest,
  ) {
    return this.hotelsService.unblockRoomPeriod(
      hotelId,
      roomId,
      query.startDate,
      query.endDate,
      request.user,
    );
  }
}
