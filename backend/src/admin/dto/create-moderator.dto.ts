import { Transform } from 'class-transformer';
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
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  firstName: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  lastName: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email: string;

  @IsIn([
    UserRole.HOTEL_MODERATOR,
    UserRole.AIRLINE_MODERATOR,
  ])
  role: UserRole;

  @IsMongoId()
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
  temporaryPassword: string;
}