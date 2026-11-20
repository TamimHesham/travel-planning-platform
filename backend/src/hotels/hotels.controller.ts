import { CurrentContentViewer, OptionalJwtAuthGuard } from '../blog/auth-bridge';
import type { ContentViewer } from '../blog/auth-bridge';
import {
  Body,
  Controller,
  Delete,
  DefaultValuePipe,
  ParseIntPipe,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiCookieAuth,
  ApiConsumes,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtCookieAuthGuard } from '../auth/guards/jwt-cookie-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/jwt-cookie-auth.guard';
import { BlockRoomPeriodDto } from './dto/block-room-period.dto';
import { CreateHotelReviewDto } from './dto/create-hotel-review.dto';
import { SetBookablePeriodsDto } from './dto/set-bookable-periods.dto';
import { CreateHotelDto } from './dto/create-hotel.dto';
import { CreateRoomDto } from './dto/create-room.dto';
import { HotelReviewsQueryDto } from './dto/hotel-reviews-query.dto';
import { HotelRoomStatusQueryDto } from './dto/hotel-room-status-query.dto';
import {
  HotelDetailsQueryDto,
  HotelAvailabilityQueryDto,
  SearchHotelsDto,
} from './dto/search-hotels.dto';
import { UnblockRoomPeriodDto } from './dto/unblock-room-period.dto';
import { UpdateHotelDto } from './dto/update-hotel.dto';
import { UpdateHotelReviewDto } from './dto/update-hotel-review.dto';
import { UpdateRoomDto } from './dto/update-room.dto';
import { HotelsAuthGuard } from './hotels-auth.guard';
import type { HotelAuthenticatedRequest } from './hotels-auth.guard';
import {
  hotelPhotoUploadOptions,
  MAX_HOTEL_PHOTOS,
} from './hotel-photo-upload.config';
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
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'List hotels assigned to the signed-in moderator' })
  listAssignedHotels(
    @Req() request: HotelAuthenticatedRequest,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
  ) {
    return this.hotelsService.listAssignedHotels(request.user, page);
  }

  @Get('media/:filename')
  @ApiOperation({ summary: 'Serve an uploaded hotel photo' })
  async serveHotelPhoto(
    @Param('filename') filename: string,
    @Res() response: Response,
  ) {
    const path = await this.hotelsService.getHotelPhotoPath(filename);
    return response.sendFile(path);
  }

  @Post(':hotelId/photos')
  @UseGuards(HotelsAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          maxItems: MAX_HOTEL_PHOTOS,
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @UseInterceptors(
    FilesInterceptor('files', MAX_HOTEL_PHOTOS, hotelPhotoUploadOptions),
  )
  @ApiOperation({
    summary: 'Upload up to five JPG or PNG hotel photos, 5 MB each (GEN-08)',
  })
  addHotelPhotos(
    @Param('hotelId') hotelId: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Req() request: HotelAuthenticatedRequest,
  ) {
    return this.hotelsService.addHotelPhotos(hotelId, files, request.user);
  }

  @Get(':hotelId/availability')
  @ApiOperation({ summary: 'Find rooms available for a date range and guests' })
  getAvailableRooms(
    @Param('hotelId') hotelId: string,
    @Query() query: HotelAvailabilityQueryDto,
  ) {
    return this.hotelsService.getAvailableRooms(hotelId, query);
  }

  @Get(':hotelId/rooms/status')
  @UseGuards(HotelsAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'List each room as available, booked, or blocked for a date range',
  })
  getRoomStatus(
    @Param('hotelId') hotelId: string,
    @Query() query: HotelRoomStatusQueryDto,
    @Req() request: HotelAuthenticatedRequest,
  ) {
    return this.hotelsService.getRoomStatus(hotelId, query, request.user);
  }

  @Get(':hotelId/reviews')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: "List a hotel's ratings and reviews, newest first",
  })
  getHotelReviews(
    @Param('hotelId') hotelId: string,
    @Query() query: HotelReviewsQueryDto,
    @CurrentContentViewer() viewer?: ContentViewer,
  ) {
    return this.hotelsService.getHotelReviews(hotelId, query, viewer);
  }

  @Post(':hotelId/reviews')
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Review a completed reservation for this hotel',
  })
  createHotelReview(
    @Param('hotelId') hotelId: string,
    @Body() dto: CreateHotelReviewDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.hotelsService.createHotelReview(
      hotelId,
      dto,
      request.user.id,
      request.user.role,
    );
  }

  @Patch(':hotelId/reviews/:reviewId')
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Edit your review for a completed reservation' })
  updateHotelReview(
    @Param('hotelId') hotelId: string,
    @Param('reviewId') reviewId: string,
    @Body() dto: UpdateHotelReviewDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.hotelsService.updateHotelReview(
      hotelId,
      reviewId,
      dto,
      request.user.id,
      request.user.role,
    );
  }

  @Delete(':hotelId/reviews/:reviewId')
  @UseGuards(JwtCookieAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Delete your review for a completed reservation' })
  deleteHotelReview(
    @Param('hotelId') hotelId: string,
    @Param('reviewId') reviewId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.hotelsService.deleteHotelReview(
      hotelId,
      reviewId,
      request.user.id,
      request.user.role,
    );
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

  @Delete(':hotelId/rooms/:roomId/permanent')
  @UseGuards(HotelsAuthGuard)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Permanently delete a room with no reservation history' })
  deleteUnusedRoom(
    @Param('hotelId') hotelId: string,
    @Param('roomId') roomId: string,
    @Req() request: HotelAuthenticatedRequest,
  ) {
    return this.hotelsService.deleteUnusedRoom(hotelId, roomId, request.user);
  }

  @Post(':hotelId/rooms/:roomId/blocked-periods')
  @UseGuards(HotelsAuthGuard)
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
