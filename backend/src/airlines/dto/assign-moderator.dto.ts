
import {
  IsMongoId,
  IsNotEmpty,
} from 'class-validator';

export class AssignModeratorDto {
  @IsMongoId()
  @IsNotEmpty()
  userId: string;
}
