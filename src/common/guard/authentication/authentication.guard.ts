import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { tokenTypeName } from '../../decorator/token.decorator.js';
import { TokenTypeEnum } from '../../enum/security.enum.js';
import type { CTXType, IAuth } from '../../interface/auth.interface.js';
import { TokenService } from '../../service/token.service.js';

@Injectable()
export class AuthenticationGuard implements CanActivate {
  constructor(
    private readonly tokenService: TokenService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      // Read Token Type
      const tokenType =
        this.reflector.getAllAndOverride<TokenTypeEnum>(tokenTypeName, [
          context.getHandler(),
          context.getClass(),
        ]) ?? TokenTypeEnum.ACCESS;

      const ctxTypeValue: CTXType = context.getType();
      let req!: IAuth;
      let authorization!: string;

      switch (ctxTypeValue) {
        case 'http':
          req = context.switchToHttp().getRequest();
          authorization = req.headers.authorization as string;
          break;
        default:
          break;
      }

      if (!authorization) {
        throw new UnauthorizedException('missing authorization');
      }

      const [key, credential] = authorization.split(' ');
      if (!key || !credential) {
        throw new UnauthorizedException('missing authorization parts');
      }

      switch (key) {
        case 'Bearer': {
          const { payload, user } = await this.tokenService.decodeToken({
            authorization: credential,
            tokenType,
          });
          req.user = user;
          req.payload = payload;
          break;
        }
        case 'Basic': {
          const [email, password] = Buffer.from(credential, 'base64')
            .toString()
            .split(':');
          req.user = await this.tokenService.basicAuth({ email, password });
          break;
        }
        default:
          throw new UnauthorizedException('invalid authorization type');
      }
      return true;
    } catch (error) {
      throw new UnauthorizedException(
        error instanceof Error ? error.message : 'Unauthorized',
      );
    }
  }
}
