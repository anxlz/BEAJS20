import { SetMetadata } from '@nestjs/common';
import { TokenTypeEnum } from '../enum/security.enum.js';

export const tokenTypeName = 'tokenType';

export const Token = (value: TokenTypeEnum = TokenTypeEnum.ACCESS) => {
  return SetMetadata(tokenTypeName, value);
};
