import { applyDecorators, UseGuards } from '@nestjs/common';
import { TokenTypeEnum } from '../enum/security.enum.js';
import { RoleEnum } from '../enum/user.enum.js';
import { AuthenticationGuard } from '../guard/authentication/authentication.guard.js';
import { AuthorizationGuard } from '../guard/authorization/authorization.guard.js';
import { Role } from './role.decorator.js';
import { Token } from './token.decorator.js';

// Token Role Guards
export const Auth = (
  role: RoleEnum = RoleEnum.USER,
  tokenType: TokenTypeEnum = TokenTypeEnum.ACCESS,
) => {
  return applyDecorators(
    Token(tokenType),
    Role(role),
    UseGuards(AuthenticationGuard, AuthorizationGuard),
  );
};
