import { SetMetadata } from '@nestjs/common';
import { RoleEnum } from '../enum/user.enum.js';

export const roleName = 'Roles';

export const Role = (role: RoleEnum = RoleEnum.USER) => {
  return SetMetadata(roleName, role);
};
