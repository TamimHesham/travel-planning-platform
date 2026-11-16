import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { plainToInstance } from 'class-transformer';
import { isMongoId, validateSync } from 'class-validator';
import { Connection } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { UsersService } from '../users/users.service';
import { User, UserRole, UserStatus } from '../users/schemas/user.schema';
import { AirlinesService } from '../airlines/airlines.service';
import { CreateModeratorDto } from './dto/create-moderator.dto';

@Injectable()
export class ModeratorCreationService {
  constructor(
    private readonly users: UsersService,
    @Optional() private readonly airlines?: AirlinesService,
    @Optional() @InjectConnection() private readonly connection?: Connection,
  ) {}

  async createModerator(
    input: unknown,
    session?: ClientSession,
    actorId?: string,
  ) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new BadRequestException('Moderator input must be an object');
    }
    const dto = plainToInstance(CreateModeratorDto, input);
    const errors = validateSync(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    });
    if (errors.length)
      throw new BadRequestException({
        message: 'Invalid moderator input',
        fields: errors.map((error) => error.property),
      });
    if (!actorId || !isMongoId(actorId))
      throw new ForbiddenException(
        'An authenticated active administrator is required',
      );
    if (!session || !session.inTransaction())
      throw new BadRequestException(
        'Moderator creation requires the caller active transaction',
      );
    if (!this.connection)
      throw new ServiceUnavailableException(
        'Transactional administrator reads are unavailable',
      );
    const actor = await this.connection
      .model<User>(User.name)
      .findById(actorId)
      .select({ role: 1, status: 1 })
      .session(session)
      .lean()
      .exec();
    if (
      !actor ||
      actor.role !== UserRole.ADMIN ||
      actor.status !== UserStatus.ACTIVE
    )
      throw new ForbiddenException(
        'An authenticated active administrator is required',
      );

    if (dto.role === UserRole.HOTEL_MODERATOR) {
      // User.assignedProviderId does not grant Hotel.moderatorId ownership.
      // No hotel/provider writes or orphan moderator account may be created here.
      throw new ServiceUnavailableException(
        'Hotel moderator creation requires the hotel owner transactional assignment interface',
      );
    }
    if (!this.airlines)
      throw new ServiceUnavailableException('Airline lookup is unavailable');
    // Existing exported owner lookup is read-only and confirms the provider type.
    // It has no session parameter: this is an existence check, not a provider lock.
    const airline = await this.airlines.findOne(dto.assignedProviderId);
    dto.assignedProviderId = airline._id.toString();
    try {
      // Member 1 owns duplicate checks, hashing, first-login state and persistence.
      return await this.users.createModerator(dto, session);
    } catch (error: unknown) {
      // Handle the race at the owner's unique email index without forwarding
      // database documents/diagnostics that might contain a credential hash.
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 11000
      )
        throw new ConflictException('Email is already registered');
      throw error;
    }
  }
}
