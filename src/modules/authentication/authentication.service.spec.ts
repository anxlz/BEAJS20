import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { OAuth2Client } from 'google-auth-library';
import { FakeCache } from '../../../test/fake-cache.js';
import { EmailSubjectEnum } from '../../common/enum/email.enum.js';
import { LogoutEnum } from '../../common/enum/security.enum.js';
import { ProviderEnum } from '../../common/enum/user.enum.js';
import { AuthenticationService } from './authentication.service.js';

const signupDto = {
  username: 'Ahmed Ali',
  email: 'ahmed@test.com',
  phone: '+201142951602',
  password: 'Mahmoud@12345',
  confirmPassword: 'Mahmoud@12345',
};

describe('AuthenticationService', () => {
  let service: AuthenticationService;
  let cache: FakeCache;
  const userRepository = {
    findOne: vi.fn(),
    createOne: vi.fn(),
    updateOne: vi.fn(),
  };
  const securityService = {
    hash: vi.fn((value: string) => Promise.resolve(`hash:${value}`)),
    compare: vi.fn((plain: string, hash: string) =>
      Promise.resolve(hash === `hash:${plain}`),
    ),
  };
  const emailEvent = { sendCode: vi.fn() };
  const tokenService = {
    createLoginCredentials: vi.fn(),
    revokeToken: vi.fn(),
  };
  const oauth2Client = { verifyIdToken: vi.fn() };
  const config = {
    getOrThrow: vi.fn().mockReturnValue('client-1,client-2'),
  } as unknown as ConfigService;

  // Last Sent Code
  const lastCode = (): string =>
    String(emailEvent.sendCode.mock.calls.at(-1)?.[0].code);

  beforeEach(() => {
    vi.clearAllMocks();
    cache = new FakeCache();
    service = new AuthenticationService(
      securityService as never,
      userRepository as never,
      cache,
      emailEvent as never,
      tokenService as never,
      config,
      oauth2Client as unknown as OAuth2Client,
    );
  });

  describe('signup', () => {
    it('creates the user and sends a confirm code', async () => {
      userRepository.findOne.mockResolvedValue(null);
      userRepository.createOne.mockResolvedValue({
        toJSON: () => ({ id: '1' }),
      });

      expect(await service.signup(signupDto)).toEqual({ id: '1' });
      expect(userRepository.findOne).toHaveBeenCalledWith({
        filter: { email: 'ahmed@test.com', paranoid: false },
      });
      expect(userRepository.createOne).toHaveBeenCalledWith({
        data: {
          email: 'ahmed@test.com',
          username: 'Ahmed Ali',
          password: 'Mahmoud@12345',
          phone: '+201142951602',
        },
      });
      expect(emailEvent.sendCode).toHaveBeenCalledWith({
        subject: EmailSubjectEnum.CONFIRM_EMAIL,
        to: 'ahmed@test.com',
        code: expect.any(Number),
      });
      expect(lastCode()).toMatch(/^\d{6}$/);
    });

    it('rejects a used email', async () => {
      userRepository.findOne.mockResolvedValue({ id: '1' });
      await expect(service.signup(signupDto)).rejects.toThrow(
        ConflictException,
      );
      expect(userRepository.createOne).not.toHaveBeenCalled();
    });
  });

  describe('confirm email', () => {
    const body = (otp: string) => ({ email: 'ahmed@test.com', otp });

    beforeEach(async () => {
      userRepository.findOne.mockResolvedValue({ id: '1' });
      await service.resendConfirmEmail({ email: 'ahmed@test.com' });
    });

    it('confirms with the right code', async () => {
      await service.confirmEmail(body(lastCode()));

      expect(userRepository.updateOne).toHaveBeenCalledWith({
        filter: { email: 'ahmed@test.com' },
        update: { confirmEmail: expect.any(Date) },
      });
      // Code Is One Time
      await expect(service.confirmEmail(body(lastCode()))).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects a wrong code', async () => {
      await expect(service.confirmEmail(body('000000'))).rejects.toThrow(
        BadRequestException,
      );
      expect(userRepository.updateOne).not.toHaveBeenCalled();
    });

    it('locks the code after five wrong tries', async () => {
      const code = lastCode();
      for (let i = 0; i < 4; i++) {
        await expect(service.confirmEmail(body('000000'))).rejects.toThrow(
          BadRequestException,
        );
      }
      const fifth = await service
        .confirmEmail(body('000000'))
        .catch((error: HttpException) => error);
      expect((fifth as HttpException).getStatus()).toBe(429);

      // Right Code Too Late
      await expect(service.confirmEmail(body(code))).rejects.toThrow(
        BadRequestException,
      );
    });

    it('fails when the account is missing or confirmed', async () => {
      userRepository.findOne.mockResolvedValue(null);
      await expect(service.confirmEmail(body(lastCode()))).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('otp limits', () => {
    beforeEach(() => {
      userRepository.findOne.mockResolvedValue({ id: '1' });
    });

    it('blocks a new code while the old one is valid', async () => {
      await service.resendConfirmEmail({ email: 'ahmed@test.com' });
      const error = await service
        .resendConfirmEmail({ email: 'ahmed@test.com' })
        .catch((e: HttpException) => e);
      expect((error as HttpException).getStatus()).toBe(429);
      expect(emailEvent.sendCode).toHaveBeenCalledTimes(1);
    });

    it('blocks after three requests', async () => {
      const otpKey = cache.otpKey({
        email: 'ahmed@test.com',
        subject: EmailSubjectEnum.CONFIRM_EMAIL,
      });
      for (let i = 0; i < 3; i++) {
        await service.resendConfirmEmail({ email: 'ahmed@test.com' });
        // Pretend Code Expired
        await cache.del({ key: otpKey });
      }
      const error = await service
        .resendConfirmEmail({ email: 'ahmed@test.com' })
        .catch((e: HttpException) => e);
      expect((error as HttpException).getStatus()).toBe(429);
      expect(emailEvent.sendCode).toHaveBeenCalledTimes(3);
    });
  });

  describe('login', () => {
    it('returns access and refresh tokens', async () => {
      const account = {
        password: 'hash:x',
        confirmEmail: new Date(),
      };
      userRepository.findOne.mockResolvedValue(account);
      tokenService.createLoginCredentials.mockResolvedValue({
        access_token: 'a',
        refresh_token: 'r',
      });

      expect(
        await service.login({ email: 'ahmed@test.com', password: 'x' }),
      ).toEqual({ access_token: 'a', refresh_token: 'r' });
      expect(tokenService.createLoginCredentials).toHaveBeenCalledWith(account);
    });

    it('fails for a missing account or wrong password', async () => {
      userRepository.findOne.mockResolvedValue(null);
      await expect(
        service.login({ email: 'a@b.com', password: 'x' }),
      ).rejects.toThrow(NotFoundException);

      userRepository.findOne.mockResolvedValue({ password: 'hash:other' });
      await expect(
        service.login({ email: 'a@b.com', password: 'x' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('asks to confirm the email first', async () => {
      userRepository.findOne.mockResolvedValue({ password: 'hash:x' });
      await expect(
        service.login({ email: 'a@b.com', password: 'x' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('rotate token and logout', () => {
    const auth = { user: { _id: 'u1' }, payload: { sub: 'u1', jti: 'j1' } };

    it('rotates the pair and revokes the old one', async () => {
      tokenService.createLoginCredentials.mockResolvedValue({
        access_token: 'a2',
        refresh_token: 'r2',
      });
      expect(await service.rotateToken(auth as never)).toEqual({
        access_token: 'a2',
        refresh_token: 'r2',
      });
      expect(tokenService.revokeToken).toHaveBeenCalledWith(auth.payload);
    });

    it('needs a bearer token to rotate', async () => {
      await expect(
        service.rotateToken({ user: auth.user } as never),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('logout only revokes this session', async () => {
      await service.logout({ flag: LogoutEnum.ONLY }, auth as never);
      expect(tokenService.revokeToken).toHaveBeenCalledWith(auth.payload);
      expect(userRepository.updateOne).not.toHaveBeenCalled();
    });

    it('logout all changes the credentials time', async () => {
      await service.logout({ flag: LogoutEnum.ALL }, auth as never);
      expect(userRepository.updateOne).toHaveBeenCalledWith({
        filter: { _id: 'u1' },
        update: { changeCredentialsTime: expect.any(Date) },
      });
      expect(tokenService.revokeToken).not.toHaveBeenCalled();
    });
  });

  describe('forgot and reset password', () => {
    it('sends a code only for a real account', async () => {
      userRepository.findOne.mockResolvedValue(null);
      await service.forgotPassword({ email: 'none@test.com' });
      expect(emailEvent.sendCode).not.toHaveBeenCalled();

      userRepository.findOne.mockResolvedValue({ id: '1' });
      await service.forgotPassword({ email: 'ahmed@test.com' });
      expect(emailEvent.sendCode).toHaveBeenCalledWith(
        expect.objectContaining({ subject: EmailSubjectEnum.FORGOT_PASSWORD }),
      );
    });

    it('resets the password with the right code', async () => {
      userRepository.findOne.mockResolvedValue({ id: '1' });
      await service.forgotPassword({ email: 'ahmed@test.com' });

      await service.resetPassword({
        email: 'ahmed@test.com',
        otp: lastCode(),
        password: 'New@12345',
        confirmPassword: 'New@12345',
      });

      expect(userRepository.updateOne).toHaveBeenCalledWith({
        filter: { email: 'ahmed@test.com' },
        update: {
          password: 'hash:New@12345',
          changeCredentialsTime: expect.any(Date),
        },
      });
    });

    it('rejects a wrong code', async () => {
      userRepository.findOne.mockResolvedValue({ id: '1' });
      await service.forgotPassword({ email: 'ahmed@test.com' });

      await expect(
        service.resetPassword({
          email: 'ahmed@test.com',
          otp: '000000',
          password: 'New@12345',
          confirmPassword: 'New@12345',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(userRepository.updateOne).not.toHaveBeenCalled();
    });
  });

  describe('gmail', () => {
    const verified = {
      email: 'g@test.com',
      email_verified: true,
      name: 'Gina Test',
      picture: 'http://img',
    };

    it('creates a google account', async () => {
      oauth2Client.verifyIdToken.mockResolvedValue({
        getPayload: () => verified,
      });
      userRepository.findOne.mockResolvedValue(null);
      userRepository.createOne.mockResolvedValue({
        toJSON: () => ({ id: '2' }),
      });

      expect(await service.signupWithGmail({ idToken: 't' })).toEqual({
        id: '2',
      });
      expect(oauth2Client.verifyIdToken).toHaveBeenCalledWith({
        idToken: 't',
        audience: ['client-1', 'client-2'],
      });
      expect(userRepository.createOne).toHaveBeenCalledWith({
        data: {
          email: 'g@test.com',
          username: 'Gina Test',
          image: 'http://img',
          provider: ProviderEnum.GOOGLE,
          confirmEmail: expect.any(Date),
        },
      });
    });

    it('turns a bad google token into 400', async () => {
      oauth2Client.verifyIdToken.mockRejectedValue(new Error('bad token'));
      await expect(service.loginWithGmail({ idToken: 't' })).rejects.toThrow(
        'Fail to verify this account',
      );
    });

    it('rejects an unverified google email', async () => {
      oauth2Client.verifyIdToken.mockResolvedValue({
        getPayload: () => ({ ...verified, email_verified: false }),
      });
      await expect(service.signupWithGmail({ idToken: 't' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects a used email on signup', async () => {
      oauth2Client.verifyIdToken.mockResolvedValue({
        getPayload: () => verified,
      });
      userRepository.findOne.mockResolvedValue({ id: '1' });
      await expect(service.signupWithGmail({ idToken: 't' })).rejects.toThrow(
        ConflictException,
      );
    });

    it('logs in a google account', async () => {
      oauth2Client.verifyIdToken.mockResolvedValue({
        getPayload: () => verified,
      });
      userRepository.findOne.mockResolvedValue({ id: '2' });
      tokenService.createLoginCredentials.mockResolvedValue({
        access_token: 'a',
        refresh_token: 'r',
      });
      expect(await service.loginWithGmail({ idToken: 't' })).toEqual({
        access_token: 'a',
        refresh_token: 'r',
      });

      userRepository.findOne.mockResolvedValue(null);
      await expect(service.loginWithGmail({ idToken: 't' })).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
