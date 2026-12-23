import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { LanguageEnum } from '../enum/security.enum.js';
import type { IAuth } from '../interface/auth.interface.js';

// Request Language
export const Language = createParamDecorator(
  (_data: unknown, context: ExecutionContext): LanguageEnum => {
    const req = context.switchToHttp().getRequest<IAuth>();
    return req.language ?? LanguageEnum.EN;
  },
);
