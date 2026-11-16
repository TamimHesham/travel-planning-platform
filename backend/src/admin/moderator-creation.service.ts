import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UsersService } from '../users/users.service';
import { CreateModeratorDto } from './dto/pending-create-moderator.dto';

@Injectable()
export class ModeratorCreationService {
  constructor(private readonly users: UsersService) {}

  // ACC-13: Internal, not an HTTP handler. Account persistence and temporary
  // password handling are blocked on owner interfaces. Never create a traveler
  // via register/createUser as a substitute for a correctly assigned moderator.
  async createModerator(input: unknown): Promise<never> {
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
    if (errors.length) {
      // Do not include DTOs, rejected values or raw validation errors/passwords.
      throw new BadRequestException({
        message: 'Invalid moderator input',
        fields: errors.map((error) => error.property),
      });
    }
    // Reuse the available owner interface only for this read-only precheck.
    // Race-safe email uniqueness still belongs to the eventual atomic creator.
    if (await this.users.findByEmail(dto.email)) {
      throw new ConflictException('Email is already registered');
    }
    // No password hashing, account/assignment writes or success response occurs.
    throw new ServiceUnavailableException(
      'ACC-13 creation is blocked pending account, temporary-password and provider integration',
    );
  }
}
