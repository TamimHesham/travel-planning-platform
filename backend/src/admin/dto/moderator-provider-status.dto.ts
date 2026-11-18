import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsMongoId } from 'class-validator';
import { UserStatus } from '../../users/schemas/user.schema';

export enum Acc15ProviderType {
  AIRLINE = 'airline',
  HOTEL = 'hotel',
}

export class ModeratorTargetDto {
  @ApiProperty({ description: 'Moderator account ID from the route path' })
  @IsMongoId()
  targetId: string;
}

export class ProviderTargetDto {
  @ApiProperty({
    enum: Acc15ProviderType,
    description: 'Provider type from the route path; not an account role',
  })
  @IsEnum(Acc15ProviderType)
  providerType: Acc15ProviderType;

  @ApiProperty({
    description:
      'Exactly one provider ID from the route path; not a moderator ID',
  })
  @IsMongoId()
  providerId: string;
}

// Future success models only; blocked service methods never return these.
export class ModeratorStatusResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: [UserStatus.ACTIVE, UserStatus.SUSPENDED] })
  status: UserStatus.ACTIVE | UserStatus.SUSPENDED;
}

export class ProviderStatusResponseDto extends ProviderTargetDto {
  @ApiProperty({
    description:
      'Provider-level activity state, mapped from the owner schema after integration',
  })
  active: boolean;
}
