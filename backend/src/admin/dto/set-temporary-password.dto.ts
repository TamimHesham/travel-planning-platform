import { ApiProperty, PickType } from '@nestjs/swagger';
import { RegisterDto } from '../../auth/dto/register.dto';

export class SetTemporaryPasswordDto extends PickType(RegisterDto, [
  'password',
] as const) {
  @ApiProperty({
    format: 'password',
    writeOnly: true,
    minLength: 8,
    maxLength: 128,
  })
  declare password: string;
}
