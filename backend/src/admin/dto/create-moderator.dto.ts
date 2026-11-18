import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import { UserRole } from '../../users/schemas/user.schema';

export class CreateModeratorDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @ApiProperty({ maxLength: 50 })
  firstName: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @ApiProperty({ maxLength: 50 })
  lastName: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @ApiProperty({ format: 'email' })
  email: string;

  @IsIn([UserRole.HOTEL_MODERATOR, UserRole.AIRLINE_MODERATOR])
  @ApiProperty({
    enum: [UserRole.AIRLINE_MODERATOR, UserRole.HOTEL_MODERATOR],
    description:
      'Role selects provider type. Hotel creation is blocked pending owner assignment integration.',
  })
  role: UserRole;

  @IsMongoId()
  @ApiProperty({
    description:
      'Exactly one provider ID. Airline role requires an existing Airline; hotel assignment is blocked.',
    pattern: '^[a-fA-F0-9]{24}$',
  })
  assignedProviderId: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/[A-Za-z]/, {
    message: 'Temporary password must contain at least one letter',
  })
  @Matches(/[0-9]/, {
    message: 'Temporary password must contain at least one digit',
  })
  @ApiProperty({
    format: 'password',
    writeOnly: true,
    minLength: 8,
    maxLength: 128,
    description:
      'Admin-set initial temporary password. Admin retains it for the existing handoff; never echoed or logged.',
  })
  @Exclude({ toPlainOnly: true })
  temporaryPassword: string;
}
export class CreatedModeratorDto {
  @ApiProperty() id: string;
  @ApiProperty() firstName: string;
  @ApiProperty() lastName: string;
  @ApiProperty({ format: 'email' }) email: string;
  @ApiProperty({ enum: [UserRole.AIRLINE_MODERATOR, UserRole.HOTEL_MODERATOR] })
  role: UserRole;
  @ApiProperty({ enum: ['active'] }) status: string;
  @ApiProperty() assignedProviderId: string;
  @ApiProperty({ enum: [true] }) mustChangePassword: boolean;
}

export class CreatedModeratorResponseDto {
  @ApiProperty() message: string;
  @ApiProperty({ type: CreatedModeratorDto }) moderator: CreatedModeratorDto;
}
