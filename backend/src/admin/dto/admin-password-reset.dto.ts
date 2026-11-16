import { ApiProperty } from '@nestjs/swagger';
import { IsMongoId } from 'class-validator';

// Member 1 generates the temporary password; never accept a password/body here.
export class AdminPasswordResetDto {
  @ApiProperty({
    description: 'User/moderator ID from the path, never from the request body',
  })
  @IsMongoId()
  targetId: string;
}

export class AdminPasswordResetPathDto {
  @ApiProperty({
    description: 'Existing user/moderator account ID',
    pattern: '^[a-fA-F0-9]{24}$',
  })
  @IsMongoId()
  id: string;
}

// Preserve the existing authenticated-administrator handoff. No example values.
export class AdminPasswordResetResponseDto {
  @ApiProperty() message: string;
  @ApiProperty() userId: string;
  @ApiProperty({
    type: String,
    format: 'password',
    readOnly: true,
    description:
      'Sensitive owner-generated temporary password, returned only to the authenticated administrator after transaction success. Never log, cache or place in audit metadata.',
  })
  temporaryPassword: string;
  @ApiProperty({
    enum: [true],
    description:
      'Account must change its password before continuing; suspension is preserved',
  })
  mustChangePassword: boolean;
}
