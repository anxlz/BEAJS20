import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  mixin,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import { processMulterUpload } from '../utils/multer/local.multer.js';

export const MulterInterceptor = ({
  isRequired = true,
  validation = [],
}: {
  isRequired?: boolean;
  validation?: string[];
} = {}) => {
  @Injectable()
  class LocalMulterInterceptor implements NestInterceptor {
    async intercept(
      context: ExecutionContext,
      next: CallHandler,
    ): Promise<Observable<unknown>> {
      try {
        await processMulterUpload({
          req: context.switchToHttp().getRequest<Request>(),
          isRequired,
          validation,
        });
      } catch (error) {
        throw new BadRequestException(
          error instanceof Error ? error.message : 'Invalid file',
        );
      }

      return next.handle();
    }
  }

  return mixin(LocalMulterInterceptor);
};
