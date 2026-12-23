import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { LanguageEnum } from '../enum/security.enum.js';
import type { IAuth } from '../interface/auth.interface.js';

@Injectable()
export class LanguageInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType<string>() !== 'http') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest<IAuth>();

    // First Language Code
    const header = req.headers['accept-language'] ?? '';
    const code = header.split(',')[0].trim().slice(0, 2).toLowerCase();

    // Default English
    const languages = Object.values(LanguageEnum) as string[];
    req.language = languages.includes(code)
      ? (code as LanguageEnum)
      : LanguageEnum.EN;

    return next.handle();
  }
}
