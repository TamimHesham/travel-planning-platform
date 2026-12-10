
import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  Patch,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  UseGuards,
  Req,
  Res,
  DefaultValuePipe,
  ParseIntPipe,
  Query,
  ForbiddenException,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';

import { AirlinesService } from './airlines.service';
import { CreateAirlineDto } from './dto/create-airline.dto';
import { UpdateAirlineDto } from './dto/update-airline.dto';
import { AssignModeratorDto } from './dto/assign-moderator.dto';
import { imageUploadOptions } from '../common/image-upload';
import { ApiBody, ApiConsumes, ApiOperation } from '@nestjs/swagger';
import { UpsertCancellationPolicyDto } from './dto/cancellation-policy.dto';

import { UsersService } from '../users/users.service';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

import { UserRole } from '../users/schemas/user.schema';
import { Request } from 'express';
import type { Response } from 'express';

interface AuthenticatedRequest extends Request {
  user: {
    sub: string;
    role: string;
    airlineId: string | null;
  };
}

@Controller('airlines')
export class AirlinesController {
  constructor(
    private readonly airlinesService: AirlinesService,
    private readonly usersService: UsersService,
  ) {}

  // Admin only: Create an airline
  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  create(@Body() createAirlineDto: CreateAirlineDto) {
    return this.airlinesService.create(createAirlineDto);
  }

  // Public: View all airlines
  @Get()
  findAll(@Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number) {
    return this.airlinesService.findAll(page);
  }

  // Public: View one airline
  @Get('media/:filename')
  @ApiOperation({ summary: 'Serve the current uploaded airline logo (GEN-08)' })
  async serveLogo(@Param('filename') filename: string, @Res() response: Response) {
    return response.sendFile(await this.airlinesService.getLogoPath(filename));
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.airlinesService.findOne(id);
  }

  // Admin only: Assign a moderator to an airline
  @Patch(':id/assign-moderator')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async assignModerator(
    @Param('id') airlineId: string,
    @Body() assignModeratorDto: AssignModeratorDto,
  ) {
    // Verify that the airline exists
    await this.airlinesService.findOne(airlineId);

    return this.usersService.assignModeratorToAirline(
      assignModeratorDto.userId,
      airlineId,
    );
  }

  // Assigned moderator only: Update their airline
  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  update(
    @Param('id') id: string,
    @Body() updateAirlineDto: UpdateAirlineDto,
    @Req() request: AuthenticatedRequest,
  ) {
    this.verifyAirlineOwnership(id, request);

    return this.airlinesService.update(id, updateAirlineDto);
  }

  // Assigned moderator only: Upload their airline logo
  @Post(':id/logo')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @UseInterceptors(FileInterceptor('file', imageUploadOptions))
  @ApiOperation({ summary: 'Replace the assigned airline logo (FLT-01, GEN-08)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  uploadLogo(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() request: AuthenticatedRequest,
  ) {
    this.verifyAirlineOwnership(id, request);

    if (!file) {
      throw new BadRequestException('Airline logo is required');
    }

    return this.airlinesService.uploadLogo(id, file);
  }

  /** FLT-17 / PAY-02: travellers (and guests) must see the policy before booking. */
  @Get(':id/public-cancellation-policy')
  getPublicCancellationPolicy(@Param('id') airlineId: string) {
    return this.airlinesService.findCancellationPolicy(airlineId);
  }

  @Get(':id/cancellation-policy')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  getCancellationPolicy(
    @Param('id') airlineId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    this.verifyAirlineOwnership(airlineId, request);
    return this.airlinesService.findCancellationPolicy(airlineId);
  }

  @Patch(':id/cancellation-policy')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  updateCancellationPolicy(
    @Param('id') airlineId: string,
    @Body() policyDto: UpsertCancellationPolicyDto,
    @Req() request: AuthenticatedRequest,
  ) {
    this.verifyAirlineOwnership(airlineId, request);
    return this.airlinesService.upsertCancellationPolicy(
      airlineId,
      policyDto,
    );
  }

  // Check that the moderator is assigned to this airline
  private verifyAirlineOwnership(
    airlineId: string,
    request: AuthenticatedRequest,
  ) {
    if (
      !request.user.airlineId ||
      request.user.airlineId !== airlineId
    ) {
      throw new ForbiddenException(
        'You can only manage your assigned airline',
      );
    }
  }
}
