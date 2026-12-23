import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { RoleEnum, ProviderEnum } from '../enum/user.enum.js';
import { TokenTypeEnum } from '../enum/security.enum.js';
import type { ITokenPayload } from '../interface/auth.interface.js';
import { SecurityService } from '../module/security/security.service.js';
import { UserRepository } from '../repository/user.repository.js';
import { CacheService } from './cache.service.js';
import type { HUser } from '../../model/user.model.js';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly securityService: SecurityService,
    private readonly userRepository: UserRepository,
    private readonly cacheService: CacheService,
  ) {}

  // Pick Secret
  private secretOf(role: RoleEnum, tokenType: TokenTypeEnum): string {
    const type = tokenType === TokenTypeEnum.REFRESH ? 'REFRESH' : 'ACCESS';
    const owner = role === RoleEnum.ADMIN ? 'ADMIN' : 'USER';
    return this.configService.getOrThrow<string>(
      `${type}_${owner}_TOKEN_SECRET`,
    );
  }

  // Seconds Life
  private expiresOf(tokenType: TokenTypeEnum): number {
    return tokenType === TokenTypeEnum.REFRESH
      ? Number(
          this.configService.get<string>('REFRESH_TOKEN_EXPIRES_IN', '604800'),
        )
      : Number(
          this.configService.get<string>('ACCESS_TOKEN_EXPIRES_IN', '1800'),
        );
  }

  async generateToken({
    user,
    tokenType,
    jti,
  }: {
    user: HUser;
    tokenType: TokenTypeEnum;
    jti: string;
  }): Promise<string> {
    return await this.jwtService.signAsync(
      // Credentials Version
      { cct: user.changeCredentialsTime?.getTime() ?? 0 },
      {
        secret: this.secretOf(user.role, tokenType),
        expiresIn: this.expiresOf(tokenType),
        subject: String(user._id),
        jwtid: jti,
        audience: [String(user.role)],
      },
    );
  }

  // Access And Refresh
  async createLoginCredentials(
    user: HUser,
    jti: string = randomUUID(),
  ): Promise<{ access_token: string; refresh_token: string }> {
    return {
      access_token: await this.generateToken({
        user,
        tokenType: TokenTypeEnum.ACCESS,
        jti,
      }),
      refresh_token: await this.generateToken({
        user,
        tokenType: TokenTypeEnum.REFRESH,
        jti,
      }),
    };
  }

  async decodeToken({
    authorization,
    tokenType = TokenTypeEnum.ACCESS,
  }: {
    authorization: string;
    tokenType?: TokenTypeEnum;
  }): Promise<{ payload: ITokenPayload; user: HUser }> {
    // Read Role First
    const decoded = this.jwtService.decode<ITokenPayload | null>(authorization);
    const role = Number(decoded?.aud?.[0]);
    if (role !== RoleEnum.USER && role !== RoleEnum.ADMIN) {
      throw new UnauthorizedException('Invalid token');
    }

    const payload = await this.jwtService.verifyAsync<ITokenPayload>(
      authorization,
      { secret: this.secretOf(role, tokenType) },
    );

    const revoked = await this.cacheService.exist({
      key: this.cacheService.revokeTokenKey({
        userId: payload.sub,
        jti: payload.jti,
      }),
    });
    if (revoked) {
      throw new UnauthorizedException('Invalid login session');
    }

    const user = await this.userRepository.findOne({
      filter: { _id: payload.sub },
    });
    if (!user) {
      throw new UnauthorizedException('Not register account');
    }

    // Logout All Devices
    if ((user.changeCredentialsTime?.getTime() ?? 0) !== payload.cct) {
      throw new UnauthorizedException('Invalid login session');
    }

    return { payload, user };
  }

  // Basic Header Login
  async basicAuth({
    email,
    password,
  }: {
    email: string;
    password: string;
  }): Promise<HUser> {
    const user = await this.userRepository.findOne({
      filter: {
        email,
        provider: ProviderEnum.SYSTEM,
        confirmEmail: { $exists: true },
      },
    });
    if (
      !user ||
      !(await this.securityService.compare(password, user.password))
    ) {
      throw new UnauthorizedException('Invalid login data');
    }
    return user;
  }

  // Block Token Pair
  async revokeToken(payload: ITokenPayload): Promise<void> {
    await this.cacheService.set({
      key: this.cacheService.revokeTokenKey({
        userId: payload.sub,
        jti: payload.jti,
      }),
      value: true,
      ttl: this.expiresOf(TokenTypeEnum.REFRESH),
    });
  }
}
