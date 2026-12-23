import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { RoleEnum } from '../../enum/user.enum.js';
import { AuthorizationGuard } from './authorization.guard.js';

const makeContext = (user?: { role: RoleEnum }) =>
  ({
    getType: () => 'http',
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext;

describe('AuthorizationGuard', () => {
  const reflector = { getAllAndOverride: vi.fn() };
  const guard = new AuthorizationGuard(reflector as unknown as Reflector);

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('lets a user into a user route', async () => {
    reflector.getAllAndOverride.mockReturnValue(RoleEnum.USER);
    expect(await guard.canActivate(makeContext({ role: RoleEnum.USER }))).toBe(
      true,
    );
  });

  it('blocks a user from an admin route', async () => {
    reflector.getAllAndOverride.mockReturnValue(RoleEnum.ADMIN);
    expect(await guard.canActivate(makeContext({ role: RoleEnum.USER }))).toBe(
      false,
    );
  });

  it('lets an admin into both', async () => {
    reflector.getAllAndOverride.mockReturnValue(RoleEnum.ADMIN);
    expect(await guard.canActivate(makeContext({ role: RoleEnum.ADMIN }))).toBe(
      true,
    );
    reflector.getAllAndOverride.mockReturnValue(RoleEnum.USER);
    expect(await guard.canActivate(makeContext({ role: RoleEnum.ADMIN }))).toBe(
      true,
    );
  });

  it('uses the user role when no role is set', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(await guard.canActivate(makeContext({ role: RoleEnum.USER }))).toBe(
      true,
    );
  });

  it('blocks a request without a user', async () => {
    reflector.getAllAndOverride.mockReturnValue(RoleEnum.USER);
    expect(await guard.canActivate(makeContext())).toBe(false);
  });
});
