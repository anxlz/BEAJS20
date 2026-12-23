import {
  Injectable,
  type NestMiddleware,
  UnauthorizedException,
} from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import { TokenTypeEnum } from '../enum/security.enum.js';
import type { IAuth } from '../interface/auth.interface.js';
import { TokenService } from '../service/token.service.js';

@Injectable()
export class AuthMiddleware implements NestMiddleware {
  constructor(private readonly tokenService: TokenService) {}

  async use(req: IAuth, _res: Response, next: NextFunction) {
    const [key, credential] = req.headers.authorization?.split(' ') ?? [];
    if (key !== 'Bearer' || !credential) {
      throw new UnauthorizedException('missing authorization');
    }

    try {
      const { payload, user } = await this.tokenService.decodeToken({
        authorization: credential,
        tokenType: TokenTypeEnum.ACCESS,
      });
      req.user = user;
      req.payload = payload;
    } catch (error) {
      throw new UnauthorizedException(
        error instanceof Error ? error.message : 'Unauthorized',
      );
    }
    next();
  }
}
