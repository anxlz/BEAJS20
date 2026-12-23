import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsMobilePhone,
  IsOptional,
  Length,
  ValidateIf,
} from 'class-validator';
import { AtLeastOneField } from '../../../common/decorator/at-least-one-field.decorator.js';

// Param Pipe
export class ContactDto {
  @IsIn(['email', 'phone'])
  type: 'email' | 'phone';

  @ValidateIf((contact: ContactDto) => contact.type === 'email')
  @IsEmail()
  email?: string;

  @ValidateIf((contact: ContactDto) => contact.type === 'phone')
  @IsMobilePhone('ar-EG')
  phone?: string;
}

// Method Pipe
export class QueryDto {
  @Transform(({ value }) => {
    if (value === 'true' || value === 1 || value === true) return true;
    if (value === 'false' || value === 0 || value === false) return false;
    return value;
  })
  @IsBoolean()
  flag: boolean;
}

// Global Pipe
@AtLeastOneField()
export class UpdateProfileDto {
  @IsOptional()
  @Length(2, 52)
  username?: string;

  @IsOptional()
  @IsMobilePhone('ar-EG')
  phone?: string;
}
