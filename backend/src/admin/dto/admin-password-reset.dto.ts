import { Exclude } from 'class-transformer';
import { ApiProperty, PickType } from '@nestjs/swagger';
import { IsMongoId } from 'class-validator';
import { RegisterDto } from '../../auth/dto/register.dto';

// ACC-07a: Reuse Member 1's password rules without registering or hashing users.
export class AdminPasswordResetDto extends PickType(RegisterDto, [
  'password',
] as const) {
  @ApiProperty({
    description:
      'User or moderator ID from the route path, never overridden by the request body',
  })
  @IsMongoId()
  targetId: string;

  @ApiProperty({
    format: 'password',
    writeOnly: true,
    minLength: 8,
    maxLength: 128,
    description:
      'Admin-set temporary password. Never returned, logged or placed in audit metadata.',
  })
  @Exclude({ toPlainOnly: true })
  password: string;
}

// Future success model only; blocked reset methods never return this response.
export class AdminPasswordResetResponseDto {
  @ApiProperty()
  targetId: string;

  @ApiProperty({
    enum: [true],
    description:
      'The owner must guarantee password change at next login before this success model can be used.',
  })
  requiresPasswordChange: boolean;
}
