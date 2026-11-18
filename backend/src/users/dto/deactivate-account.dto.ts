import { Equals, IsBoolean } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class DeactivateAccountDto {
  @ApiProperty({
    enum: [true],
    description: 'Explicit confirmation of account deactivation',
  })
  @IsBoolean()
  @Equals(true)
  confirmed: boolean;
}
