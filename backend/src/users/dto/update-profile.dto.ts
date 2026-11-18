import {
  IsOptional,
  IsString,
  IsNotEmpty,
  MaxLength,
  Matches,
  IsIn,
} from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  firstName?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  lastName?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9]{7,15}$/, {
    message:
      'Phone number must contain 7 to 15 digits, optionally starting with +',
  })
  phoneNumber?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/, {
    message:
      'Preferred currency must be a supported three-letter currency code',
  })
  preferredCurrency?: string;
}
