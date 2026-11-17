
import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  Patch,
  Put,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  UseGuards,
  Req,
  ForbiddenException,
  Res,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';

import { AirlinesService } from './airlines.service';
import { CreateAirlineDto } from './dto/create-airline.dto';
import { UpdateAirlineDto } from './dto/update-airline.dto';
import { AssignModeratorDto } from './dto/assign-moderator.dto';
import { airlineUploadOptions } from './config/airline-upload.config';
import { UpsertCancellationPolicyDto } from './dto/cancellation-policy.dto';
import { UpsertBaggagePolicyDto } from './dto/baggage-policy.dto';

import { UsersService } from '../users/users.service';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

import { UserRole } from '../users/schemas/user.schema';
import type { Request, Response } from 'express';
import { basename, resolve } from 'node:path';
import { existsSync } from 'node:fs';

interface AuthenticatedRequest extends Request {
  user: {
    sub: string;
    role: string;
    airlineId: string | null;
  };
}

@Controller('airlines')
@ApiTags('Airlines')
export class AirlinesController {
  constructor(
    private readonly airlinesService: AirlinesService,
    private readonly usersService: UsersService,
  ) {}

  // Admin only: Create an airline
  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Create an airline (administrator)' })
  create(@Body() createAirlineDto: CreateAirlineDto) {
    return this.airlinesService.create(createAirlineDto);
  }

  // Public: View all airlines
  @Get()
  findAll() {
    return this.airlinesService.findAll();
  }

  // Public: View one airline
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.airlinesService.findOne(id);
  }

  @Get(':id/logo/:filename')
  async getLogo(
    @Param('id') id: string,
    @Param('filename') requestedFilename: string,
    @Res() response: Response,
  ) {
    const airline = await this.airlinesService.findOne(id);
    if (!airline.logo) throw new BadRequestException('Airline logo is not available');
    const filename = basename(airline.logo);
    if (
      filename !== requestedFilename ||
      !/^\d+-\d+\.(?:jpg|png)$/.test(filename)
    ) {
      throw new BadRequestException('Airline logo reference is invalid');
    }
    const filePath = resolve(process.cwd(), 'uploads', 'airlines', filename);
    if (!existsSync(filePath)) throw new BadRequestException('Airline logo file is missing');
    return response.sendFile(filePath);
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
  @ApiCookieAuth('access_token')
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
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Upload the assigned airline logo' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file', airlineUploadOptions))
  uploadLogo(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() request: AuthenticatedRequest,
  ) {
    this.verifyAirlineOwnership(id, request);

    if (!file) {
      throw new BadRequestException('Airline logo is required');
    }

    const logoUrl = `/api/airlines/${id}/logo/${file.filename}`;

    return this.airlinesService.updateLogo(id, logoUrl);
  }

  @Get(':id/baggage-policy')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Read the assigned airline extra-baggage policy' })
  getBaggagePolicy(
    @Param('id') airlineId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    this.verifyAirlineOwnership(airlineId, request);
    return this.airlinesService.findBaggagePolicy(airlineId);
  }

  @Put(':id/baggage-policy')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Set the assigned airline extra-baggage policy' })
  putBaggagePolicy(
    @Param('id') airlineId: string,
    @Body() policyDto: UpsertBaggagePolicyDto,
    @Req() request: AuthenticatedRequest,
  ) {
    this.verifyAirlineOwnership(airlineId, request);
    return this.airlinesService.upsertBaggagePolicy(airlineId, policyDto);
  }

  @Get(':id/cancellation-policy')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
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
  @ApiCookieAuth('access_token')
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

  @Put(':id/cancellation-policy')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.AIRLINE_MODERATOR)
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Replace cancellation policy for the assigned airline' })
  replaceCancellationPolicy(
    @Param('id') airlineId: string,
    @Body() policyDto: UpsertCancellationPolicyDto,
    @Req() request: AuthenticatedRequest,
  ) {
    this.verifyAirlineOwnership(airlineId, request);
    return this.airlinesService.upsertCancellationPolicy(airlineId, policyDto);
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
