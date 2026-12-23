import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { TokenTypeEnum } from '../../enum/security.enum.js';
import { AuthenticationGuard } from './authentication.guard.js';

const makeContext = (headers: Record<string, string>) => {
  const req: Record<string, unknown> = { headers };
  const context = {
    getType: () => 'http',
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  return { context, req };
};

describe('AuthenticationGuard', () => {
  const tokenService = { decodeToken: vi.fn(), basicAuth: vi.fn() };
  const reflector = { getAllAndOverride: vi.fn() };
  const guard = new AuthenticationGuard(
    tokenService as never,
    reflector as unknown as Reflector,
  );

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('rejects a missing header', async () => {
    const { context } = makeContext({});
    await expect(guard.canActivate(context)).rejects.toThrow(
      'missing authorization',
    );
  });

  it('rejects a header without a credential', async () => {
    const { context } = makeContext({ authorization: 'Bearer' });
    await expect(guard.canActivate(context)).rejects.toThrow(
      'missing authorization parts',
    );
  });

  it('rejects an unknown scheme', async () => {
    const { context } = makeContext({ authorization: 'Token abc' });
    await expect(guard.canActivate(context)).rejects.toThrow(
      'invalid authorization type',
    );
  });

  it('sets user and payload for a valid bearer token', async () => {
    reflector.getAllAndOverride.mockReturnValue(TokenTypeEnum.REFRESH);
    tokenService.decodeToken.mockResolvedValue({
      payload: { jti: '1' },
      user: { role: 0 },
    });
    const { context, req } = makeContext({ authorization: 'Bearer abc' });

    expect(await guard.canActivate(context)).toBe(true);
    expect(tokenService.decodeToken).toHaveBeenCalledWith({
      authorization: 'abc',
      tokenType: TokenTypeEnum.REFRESH,
    });
    expect(req.user).toEqual({ role: 0 });
    expect(req.payload).toEqual({ jti: '1' });
  });

  it('defaults to the access token type', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    tokenService.decodeToken.mockResolvedValue({ payload: {}, user: {} });
    const { context } = makeContext({ authorization: 'Bearer abc' });

    await guard.canActivate(context);
    expect(tokenService.decodeToken).toHaveBeenCalledWith({
      authorization: 'abc',
      tokenType: TokenTypeEnum.ACCESS,
    });
  });

  it('turns token errors into 401', async () => {
    tokenService.decodeToken.mockRejectedValue(new Error('jwt expired'));
    const { context } = makeContext({ authorization: 'Bearer abc' });

    await expect(guard.canActivate(context)).rejects.toThrow(
      new UnauthorizedException('jwt expired'),
    );
  });

  it('supports the basic scheme', async () => {
    tokenService.basicAuth.mockResolvedValue({ email: 'a@b.com' });
    const credential = Buffer.from('a@b.com:Pass@123').toString('base64');
    const { context, req } = makeContext({
      authorization: `Basic ${credential}`,
    });

    expect(await guard.canActivate(context)).toBe(true);
    expect(tokenService.basicAuth).toHaveBeenCalledWith({
      email: 'a@b.com',
      password: 'Pass@123',
    });
    expect(req.user).toEqual({ email: 'a@b.com' });
  });
});
