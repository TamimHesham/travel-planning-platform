import { Transform, Exclude } from 'class-transformer';
import { Equals, IsEnum, IsMongoId } from 'class-validator';
import { ApiProperty, PickType } from '@nestjs/swagger';
import { RegisterDto } from '../../auth/dto/register.dto';
import { UserRole } from '../../users/schemas/user.schema';

// ACC-13 request discriminator only: this is not a new persisted UserRole.
export enum ModeratorProviderType {
  AIRLINE = 'airline',
  HOTEL = 'hotel',
}

// Reuse Member 1's existing name/email/password validation, never registration
// itself: that method currently creates travelers and requires guest consent.
export class CreateModeratorDto extends PickType(RegisterDto, [
  'firstName',
  'lastName',
  'email',
  'password',
] as const) {
  @ApiProperty({ maxLength: 50 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  firstName: string;

  @ApiProperty({ maxLength: 50 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  lastName: string;

  @ApiProperty({ format: 'email' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  email: string;

  @ApiProperty({
    format: 'password',
    writeOnly: true,
    minLength: 8,
    maxLength: 128,
    description:
      'Admin-set temporary password. Uses Member 1 password rules. Never returned or logged.',
  })
  @Exclude({ toPlainOnly: true })
  password: string;

  @ApiProperty({
    enum: [UserRole.MODERATOR],
    description:
      'Existing generic owner role only; providerType selects airline/hotel intent. Persistent role/assignment integration is blocked.',
  })
  @Equals(UserRole.MODERATOR)
  role: UserRole.MODERATOR;

  @ApiProperty({
    enum: ModeratorProviderType,
    description:
      'Exactly one provider category; this does not implement provider authorization.',
  })
  @IsEnum(ModeratorProviderType)
  providerType: ModeratorProviderType;

  @ApiProperty({
    description:
      'Exactly one hotel or airline ID, interpreted using providerType; existence verification is blocked.',
  })
  @IsMongoId()
  providerId: string;
}

// Future response shape only. No successful response is returned while blocked.
export class CreatedModeratorResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ format: 'email' })
  email: string;

  @ApiProperty({ enum: [UserRole.MODERATOR] })
  role: UserRole.MODERATOR;

  @ApiProperty({ enum: ModeratorProviderType })
  providerType: ModeratorProviderType;

  @ApiProperty()
  providerId: string;

  @ApiProperty({
    enum: [true],
    description:
      'Creation must guarantee a password change on first login before this success model can be used.',
  })
  mustChangePassword: boolean;
}
