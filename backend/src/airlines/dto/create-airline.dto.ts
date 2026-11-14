import {
  IsString,
  IsNotEmpty,
  MaxLength,
} from 'class-validator';

export class CreateAirlineDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  code: string;
}