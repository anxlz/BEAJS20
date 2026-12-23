import {
  IsDateString,
  IsIn,
  IsMobilePhone,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsStrongPassword,
  Matches,
  Validate,
} from 'class-validator';
import { AtLeastOneField } from '../../../common/decorator/at-least-one-field.decorator.js';
import { MatchBetweenFields } from '../../../common/decorator/match-between-fields.decorator.js';
import { GenderEnum } from '../../../common/enum/user.enum.js';

@AtLeastOneField()
export class UpdateProfileDto {
  @IsOptional()
  @Matches(/^\S{2,25} \S{2,25}$/, {
    message: 'username must be first and last name (2-25 characters each)',
  })
  username?: string;

  @IsOptional()
  @IsMobilePhone('ar-EG')
  phone?: string;

  @IsOptional()
  @IsIn([GenderEnum.MALE, GenderEnum.FEMALE])
  gender?: GenderEnum;

  @IsOptional()
  @IsDateString()
  DOB?: string;
}

export class UpdatePasswordDto {
  @IsString()
  @IsNotEmpty()
  oldPassword: string;

  @IsStrongPassword()
  password: string;

  @Validate(MatchBetweenFields, ['password'])
  confirmPassword: string;
}

export class UserIdDto {
  @IsMongoId()
  userId: string;
}
