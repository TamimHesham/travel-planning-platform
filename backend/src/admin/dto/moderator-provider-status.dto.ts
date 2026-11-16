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

// Actual shared account-route response for moderator targets. Notifications
// are attempted after commit; receipt never claims atomic delivery or retry.
export class ModeratorNotificationReceiptDto {
  @ApiProperty({
    enum: ['created', 'failed', 'unavailable'],
    description:
      'created means persisted in-app record, not read/delivery acknowledgement; failed/unavailable has no queued retry',
  })
  status: 'created' | 'failed' | 'unavailable';
  @ApiProperty({ enum: [false] }) transactional: false;
}

export class ModeratorStatusResponseDto {
  @ApiProperty()
  message: string;

  @ApiProperty()
  userId: string;

  @ApiProperty({ enum: [UserStatus.ACTIVE, UserStatus.SUSPENDED] })
  status: UserStatus.ACTIVE | UserStatus.SUSPENDED;

  @ApiProperty({ type: ModeratorNotificationReceiptDto })
  notification: ModeratorNotificationReceiptDto;
}

// Planning-only model; provider lifecycle persistence remains blocked.
export class ProviderStatusResponseDto extends ProviderTargetDto {
  @ApiProperty({
    description:
      'Provider-level activity state, mapped from the owner schema after integration',
  })
  active: boolean;
}
