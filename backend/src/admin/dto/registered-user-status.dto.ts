import { ApiProperty } from '@nestjs/swagger';
import { IsMongoId } from 'class-validator';
import { UserStatus } from '../../users/schemas/user.schema';

// ACC-16: Path target only. No arbitrary status, actor, reason or timestamp body.
export class RegisteredUserTargetDto {
  @ApiProperty({
    description: 'Registered traveler account ID from the route path',
  })
  @IsMongoId()
  targetId: string;
}

// Existing shared route path: traveler policy is ACC-16, moderator persistence
// remains the already integrated path. Role is read from trusted account data.
export class AccountStatusPathDto {
  @ApiProperty({
    description: 'Account ID from the path; administrators are not eligible',
    pattern: '^[a-fA-F0-9]{24}$',
  })
  @IsMongoId()
  id: string;
}

// Preserve the actual owner response contract.
export class RegisteredUserStatusResponseDto {
  @ApiProperty()
  message: string;

  @ApiProperty()
  userId: string;

  @ApiProperty({ enum: [UserStatus.ACTIVE, UserStatus.SUSPENDED] })
  status: UserStatus.ACTIVE | UserStatus.SUSPENDED;
}
