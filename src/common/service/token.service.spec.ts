import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { FakeCache } from '../../../test/fake-cache.js';
import { TokenTypeEnum } from '../enum/security.enum.js';
import { RoleEnum } from '../enum/user.enum.js';
import { TokenService } from './token.service.js';

const secrets: Record<string, string> = {
  ACCESS_USER_TOKEN_SECRET: 'access-user',
  REFRESH_USER_TOKEN_SECRET: 'refresh-user',
  ACCESS_ADMIN_TOKEN_SECRET: 'access-admin',
  REFRESH_ADMIN_TOKEN_SECRET: 'refresh-admin',
};
const config = {
  get: (key: string, fallback?: string) => secrets[key] ?? fallback,
  getOrThrow: (key: string) => {
    if (!(key in secrets)) {
      throw new Error(`Missing ${key}`);
    }
    return secrets[key];
  },
} as unknown as ConfigService;

const makeUser = (extra: Record<string, unknown> = {}) =>
  ({ _id: '65f000000000000000000001', role: RoleEnum.USER, ...extra }) as never;

describe('TokenService', () => {
  let cache: FakeCache;
  let userRepository: { findOne: ReturnType<typeof vi.fn> };
  let service: TokenService;

  beforeEach(() => {
    cache = new FakeCache();
    userRepository = { findOne: vi.fn() };
    service = new TokenService(
      new JwtService(),
      config,
      {} as never,
      userRepository as never,
      cache,
    );
  });

  it('creates access and refresh tokens with one jti', async () => {
    const user = makeUser();
    const tokens = await service.createLoginCredentials(user);
    userRepository.findOne.mockResolvedValue(user);

    const access = await service.decodeToken({
      authorization: tokens.access_token,
    });
    const refresh = await service.decodeToken({
      authorization: tokens.refresh_token,
      tokenType: TokenTypeEnum.REFRESH,
    });

    expect(access.payload.sub).toBe('65f000000000000000000001');
    expect(access.payload.aud).toEqual(['0']);
    expect(access.payload.jti).toBe(refresh.payload.jti);
    expect(access.user).toBe(user);
  });

  it('rejects a refresh token used as access token', async () => {
    const tokens = await service.createLoginCredentials(makeUser());
    await expect(
      service.decodeToken({ authorization: tokens.refresh_token }),
    ).rejects.toThrow('invalid signature');
  });

  it('uses the admin secrets for an admin', async () => {
    const admin = makeUser({ role: RoleEnum.ADMIN });
    userRepository.findOne.mockResolvedValue(admin);
    const tokens = await service.createLoginCredentials(admin);

    const { payload } = await service.decodeToken({
      authorization: tokens.access_token,
    });
    expect(payload.aud).toEqual(['1']);
  });

  it('rejects garbage tokens', async () => {
    await expect(
      service.decodeToken({ authorization: 'not-a-token' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a revoked token pair', async () => {
    const user = makeUser();
    userRepository.findOne.mockResolvedValue(user);
    const tokens = await service.createLoginCredentials(user);
    const { payload } = await service.decodeToken({
      authorization: tokens.access_token,
    });

    await service.revokeToken(payload);

    await expect(
      service.decodeToken({ authorization: tokens.access_token }),
    ).rejects.toThrow('Invalid login session');
    await expect(
      service.decodeToken({
        authorization: tokens.refresh_token,
        tokenType: TokenTypeEnum.REFRESH,
      }),
    ).rejects.toThrow('Invalid login session');
  });

  it('rejects when the user is missing or frozen', async () => {
    const tokens = await service.createLoginCredentials(makeUser());
    userRepository.findOne.mockResolvedValue(null);
    await expect(
      service.decodeToken({ authorization: tokens.access_token }),
    ).rejects.toThrow('Not register account');
  });

  it('logout all kills old tokens but not new ones', async () => {
    const oldTokens = await service.createLoginCredentials(makeUser());

    // Credentials Changed Now
    const changed = makeUser({ changeCredentialsTime: new Date() });
    userRepository.findOne.mockResolvedValue(changed);
    const newTokens = await service.createLoginCredentials(changed);

    await expect(
      service.decodeToken({ authorization: oldTokens.access_token }),
    ).rejects.toThrow('Invalid login session');
    await expect(
      service.decodeToken({ authorization: newTokens.access_token }),
    ).resolves.toHaveProperty('payload');
  });

  it('a change right after login still kills the new token', async () => {
    // Two Changes One Second
    const first = makeUser({
      changeCredentialsTime: new Date(1_700_000_000_100),
    });
    const tokens = await service.createLoginCredentials(first);

    const second = makeUser({
      changeCredentialsTime: new Date(1_700_000_000_900),
    });
    userRepository.findOne.mockResolvedValue(second);

    await expect(
      service.decodeToken({ authorization: tokens.access_token }),
    ).rejects.toThrow('Invalid login session');
  });

  it('basic auth needs the right password', async () => {
    const compare = vi.fn();
    const withSecurity = new TokenService(
      new JwtService(),
      config,
      { compare } as never,
      userRepository as never,
      cache,
    );
    userRepository.findOne.mockResolvedValue({ password: 'hash' });

    compare.mockResolvedValue(true);
    await expect(
      withSecurity.basicAuth({ email: 'a@b.com', password: 'x' }),
    ).resolves.toEqual({ password: 'hash' });

    compare.mockResolvedValue(false);
    await expect(
      withSecurity.basicAuth({ email: 'a@b.com', password: 'x' }),
    ).rejects.toThrow('Invalid login data');
  });
});
