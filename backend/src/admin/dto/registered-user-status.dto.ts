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

// Future guarded response model; current blocked operations never return success.
export class RegisteredUserStatusResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: [UserStatus.ACTIVE, UserStatus.SUSPENDED] })
  status: UserStatus.ACTIVE | UserStatus.SUSPENDED;
}
