import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import { EmailSubjectEnum } from '../../common/enum/email.enum.js';
import { LogoutEnum } from '../../common/enum/security.enum.js';
import { ProviderEnum } from '../../common/enum/user.enum.js';
import { EmailEvent } from '../../common/event/email.event.js';
import type {
  IAuth,
  ITokenPayload,
} from '../../common/interface/auth.interface.js';
import type { IUser } from '../../common/interface/user.interface.js';
import { SecurityService } from '../../common/module/security/security.service.js';
import { UserRepository } from '../../common/repository/user.repository.js';
import { CacheService } from '../../common/service/cache.service.js';
import { TokenService } from '../../common/service/token.service.js';
import { createOtp } from '../../common/utils/otp.js';
import type { HUser } from '../../model/user.model.js';
import type {
  ConfirmEmailDto,
  EmailDto,
  GmailDto,
  LoginDto,
  LogoutDto,
  ResetPasswordDto,
  SignupDto,
} from './dto/authentication.dto.js';

@Injectable()
export class AuthenticationService {
  constructor(
    private readonly securityService: SecurityService,
    private readonly userRepository: UserRepository,
    private readonly cacheService: CacheService,
    private readonly emailEvent: EmailEvent,
    private readonly tokenService: TokenService,
    private readonly configService: ConfigService,
    private readonly oauth2Client: OAuth2Client,
  ) {}

  // ---------- Otp Helpers ----------
  private async sendEmailOtp({
    email,
    subject,
    expiresIn = 120,
    maxTrials = 3,
    blockInSeconds = 3600,
  }: {
    email: string;
    subject: EmailSubjectEnum;
    expiresIn?: number;
    maxTrials?: number;
    blockInSeconds?: number;
  }): Promise<void> {
    const otpKey = this.cacheService.otpKey({ email, subject });
    const trialsKey = this.cacheService.otpTrialsKey({ email, subject });

    const otpTtl = await this.cacheService.ttl({ key: otpKey });
    if (otpTtl > 0) {
      throw new HttpException(
        `Old otp still valid, try again after ${otpTtl}s`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const trials = Number(await this.cacheService.get({ key: trialsKey })) || 0;
    if (trials >= maxTrials) {
      throw new HttpException(
        'Max otp requests reached, try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const code = createOtp();
    await this.cacheService.set({
      key: otpKey,
      value: await this.securityService.hash(String(code)),
      ttl: expiresIn,
    });
    // Block Starts Once
    if ((await this.cacheService.incr({ key: trialsKey })) === 1) {
      await this.cacheService.expire({ key: trialsKey, ttl: blockInSeconds });
    }

    this.emailEvent.sendCode({ subject, to: email, code });
  }

  private async verifyEmailOtp({
    email,
    subject,
    otp,
  }: {
    email: string;
    subject: EmailSubjectEnum;
    otp: string;
  }): Promise<void> {
    const otpKey = this.cacheService.otpKey({ email, subject });
    const trialsKey = this.cacheService.otpTrialsKey({ email, subject });
    const verifyKey = this.cacheService.otpVerifyKey({ email, subject });

    const hashedOtp = await this.cacheService.get({ key: otpKey });
    if (!hashedOtp) {
      throw new BadRequestException('Invalid or expired otp');
    }

    if (!(await this.securityService.compare(otp, hashedOtp))) {
      // Wrong Code Limit
      const wrong = await this.cacheService.incr({ key: verifyKey });
      await this.cacheService.expire({ key: verifyKey, ttl: 600 });
      if (wrong >= 5) {
        await this.cacheService.del({ key: [otpKey, verifyKey] });
        throw new HttpException(
          'Too many wrong codes, request a new code',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new BadRequestException('Invalid or expired otp');
    }

    await this.cacheService.del({ key: [otpKey, verifyKey, trialsKey] });
  }

  // ---------- Signup ----------
  async signup({
    email,
    password,
    phone,
    username,
  }: SignupDto): Promise<IUser> {
    // Archived Counts Too
    const exist = await this.userRepository.findOne({
      filter: { email, paranoid: false },
    });
    if (exist) {
      throw new ConflictException('Email exist');
    }
    // Hooks Hash Password
    const user = await this.userRepository.createOne({
      data: { email, username, password, phone },
    });
    await this.sendEmailOtp({
      email,
      subject: EmailSubjectEnum.CONFIRM_EMAIL,
    });
    return user.toJSON();
  }

  async confirmEmail({ email, otp }: ConfirmEmailDto): Promise<void> {
    const account = await this.userRepository.findOne({
      filter: {
        email,
        provider: ProviderEnum.SYSTEM,
        confirmEmail: { $exists: false },
      },
    });
    if (!account) {
      throw new NotFoundException('Invalid account or already confirmed');
    }
    await this.verifyEmailOtp({
      email,
      subject: EmailSubjectEnum.CONFIRM_EMAIL,
      otp,
    });
    await this.userRepository.updateOne({
      filter: { email },
      update: { confirmEmail: new Date() },
    });
  }

  async resendConfirmEmail({ email }: EmailDto): Promise<void> {
    const account = await this.userRepository.findOne({
      filter: {
        email,
        provider: ProviderEnum.SYSTEM,
        confirmEmail: { $exists: false },
      },
    });
    if (!account) {
      throw new NotFoundException('Invalid account or already confirmed');
    }
    await this.sendEmailOtp({
      email,
      subject: EmailSubjectEnum.CONFIRM_EMAIL,
    });
  }

  // ---------- Login ----------
  async login({ email, password }: LoginDto) {
    const account = await this.userRepository.findOne({
      filter: { email, provider: ProviderEnum.SYSTEM },
    });
    if (
      !account ||
      !(await this.securityService.compare(password, account.password))
    ) {
      throw new NotFoundException('Invalid login data');
    }
    if (!account.confirmEmail) {
      throw new ForbiddenException('Please confirm your email first');
    }
    return await this.tokenService.createLoginCredentials(account);
  }

  // New Pair Old Revoked
  async rotateToken({ user, payload }: Pick<IAuth, 'user' | 'payload'>) {
    this.requirePayload(payload);
    const credentials = await this.tokenService.createLoginCredentials(user);
    await this.tokenService.revokeToken(payload);
    return credentials;
  }

  async logout(
    { flag }: LogoutDto,
    { user, payload }: Pick<IAuth, 'user' | 'payload'>,
  ): Promise<void> {
    if (flag === LogoutEnum.ALL) {
      // Old Tokens Die
      await this.userRepository.updateOne({
        filter: { _id: user._id },
        update: { changeCredentialsTime: new Date() },
      });
      return;
    }
    this.requirePayload(payload);
    await this.tokenService.revokeToken(payload);
  }

  // Bearer Only
  private requirePayload(payload?: ITokenPayload): asserts payload {
    if (!payload) {
      throw new UnauthorizedException('Bearer token required');
    }
  }

  // ---------- Password ----------
  async forgotPassword({ email }: EmailDto): Promise<void> {
    const account = await this.userRepository.findOne({
      filter: {
        email,
        provider: ProviderEnum.SYSTEM,
        confirmEmail: { $exists: true },
      },
    });
    // Same Reply Always
    if (account) {
      await this.sendEmailOtp({
        email,
        subject: EmailSubjectEnum.FORGOT_PASSWORD,
      });
    }
  }

  async resetPassword({
    email,
    otp,
    password,
  }: ResetPasswordDto): Promise<void> {
    const account = await this.userRepository.findOne({
      filter: {
        email,
        provider: ProviderEnum.SYSTEM,
        confirmEmail: { $exists: true },
      },
    });
    if (!account) {
      throw new BadRequestException('Invalid or expired otp');
    }
    await this.verifyEmailOtp({
      email,
      subject: EmailSubjectEnum.FORGOT_PASSWORD,
      otp,
    });
    // Update Skips Hooks
    await this.userRepository.updateOne({
      filter: { email },
      update: {
        password: await this.securityService.hash(password),
        changeCredentialsTime: new Date(),
      },
    });
  }

  // ---------- Gmail ----------
  private async verifyGmailAccount(idToken: string): Promise<TokenPayload> {
    const audience = this.configService
      .getOrThrow<string>('WEB_CLIENT_IDS')
      .split(',');
    // Bad Token Is 400
    const ticket = await this.oauth2Client
      .verifyIdToken({ idToken, audience })
      .catch(() => {
        throw new BadRequestException('Fail to verify this account');
      });
    const payload = ticket.getPayload();
    if (!payload?.email || !payload.email_verified) {
      throw new BadRequestException('Fail to verify this account');
    }
    return payload;
  }

  async signupWithGmail({ idToken }: GmailDto): Promise<IUser> {
    const payload = await this.verifyGmailAccount(idToken);
    const exist = await this.userRepository.findOne({
      filter: { email: payload.email, paranoid: false },
    });
    if (exist) {
      throw new ConflictException('Email exist');
    }
    const user = await this.userRepository.createOne({
      data: {
        email: payload.email,
        username: payload.name,
        image: payload.picture,
        provider: ProviderEnum.GOOGLE,
        confirmEmail: new Date(),
      },
    });
    return user.toJSON();
  }

  async loginWithGmail({ idToken }: GmailDto) {
    const payload = await this.verifyGmailAccount(idToken);
    const account: HUser | null = await this.userRepository.findOne({
      filter: { email: payload.email, provider: ProviderEnum.GOOGLE },
    });
    if (!account) {
      throw new NotFoundException('Not register account or invalid provider');
    }
    return await this.tokenService.createLoginCredentials(account);
  }
}
