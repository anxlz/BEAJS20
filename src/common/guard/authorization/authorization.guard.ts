import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { roleName } from '../../decorator/role.decorator.js';
import { RoleEnum } from '../../enum/user.enum.js';
import type { CTXType, IAuth } from '../../interface/auth.interface.js';
import type { HUser } from '../../../model/user.model.js';

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Read Needed Role
    const currentRequiredRole =
      this.reflector.getAllAndOverride<RoleEnum>(roleName, [
        context.getHandler(),
        context.getClass(),
      ]) ?? RoleEnum.USER;

    const ctxTypeValue: CTXType = context.getType();
    let user: HUser | undefined;

    switch (ctxTypeValue) {
      case 'http':
        user = context.switchToHttp().getRequest<IAuth>().user;
        break;
      default:
        break;
    }

    // Admin Passes User
    return !!user && user.role >= currentRequiredRole;
  }
}
