import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { IAuth } from '../interface/auth.interface.js';

// Request User
export const User = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    return context.switchToHttp().getRequest<IAuth>().user;
  },
);
