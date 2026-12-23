import {
  IsEmail,
  IsEnum,
  IsMobilePhone,
  IsNotEmpty,
  IsString,
  IsStrongPassword,
  Matches,
  Validate,
} from 'class-validator';
import { MatchBetweenFields } from '../../../common/decorator/match-between-fields.decorator.js';
import { LogoutEnum } from '../../../common/enum/security.enum.js';

export class EmailDto {
  @IsEmail()
  email: string;
}

export class LoginDto extends EmailDto {
  @IsStrongPassword()
  password: string;
}

export class SignupDto extends LoginDto {
  // First And Last
  @Matches(/^\S{2,25} \S{2,25}$/, {
    message: 'username must be first and last name (2-25 characters each)',
  })
  username: string;

  @IsMobilePhone('ar-EG')
  phone: string;

  @Validate(MatchBetweenFields, ['password'])
  confirmPassword: string;
}

export class ConfirmEmailDto extends EmailDto {
  // Six Digits
  @Matches(/^\d{6}$/, { message: 'otp must be 6 digits' })
  otp: string;
}

export class ResetPasswordDto extends ConfirmEmailDto {
  @IsStrongPassword()
  password: string;

  @Validate(MatchBetweenFields, ['password'])
  confirmPassword: string;
}

export class LogoutDto {
  @IsEnum(LogoutEnum)
  flag: LogoutEnum;
}

export class GmailDto {
  @IsString()
  @IsNotEmpty()
  idToken: string;
}
