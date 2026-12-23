import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  ConfirmEmailDto,
  GmailDto,
  LoginDto,
  LogoutDto,
  ResetPasswordDto,
  SignupDto,
} from './authentication.dto.js';

const validSignup = {
  username: 'Ahmed Ali',
  email: 'ahmed@test.com',
  phone: '+201142951602',
  password: 'Mahmoud@12345',
  confirmPassword: 'Mahmoud@12345',
};

const messages = async (cls: new () => object, plain: object) =>
  (await validate(plainToInstance(cls, plain))).flatMap((error) =>
    Object.values(error.constraints ?? {}),
  );

describe('Auth DTOs (class-validator)', () => {
  it('accepts a valid signup', async () => {
    expect(await messages(SignupDto, validSignup)).toEqual([]);
  });

  it('rejects a different confirmPassword', async () => {
    expect(
      await messages(SignupDto, { ...validSignup, confirmPassword: 'nope' }),
    ).toEqual(['confirmPassword must match password']);
  });

  it('rejects bad email, phone, password and username', async () => {
    const result = await messages(SignupDto, {
      username: 'Ahmed',
      email: 'bad',
      phone: '123',
      password: 'weak',
      confirmPassword: 'weak',
    });
    expect(result).toEqual(
      expect.arrayContaining([
        'username must be first and last name (2-25 characters each)',
        'email must be an email',
        'phone must be a phone number',
        'password is not strong enough',
      ]),
    );
  });

  it('login only needs email and password', async () => {
    expect(
      await messages(LoginDto, { email: 'a@b.com', password: 'Mahmoud@12345' }),
    ).toEqual([]);
  });

  it('rejects a username part longer than 25 characters', async () => {
    expect(
      await messages(SignupDto, {
        ...validSignup,
        username: `${'a'.repeat(26)} Ali`,
      }),
    ).toEqual(['username must be first and last name (2-25 characters each)']);
  });

  it('confirm email needs a six digit otp', async () => {
    expect(
      await messages(ConfirmEmailDto, { email: 'a@b.com', otp: '123456' }),
    ).toEqual([]);
    expect(
      await messages(ConfirmEmailDto, { email: 'a@b.com', otp: '12345' }),
    ).toEqual(['otp must be 6 digits']);
  });

  it('reset password checks otp and confirm password', async () => {
    const valid = {
      email: 'a@b.com',
      otp: '123456',
      password: 'New@12345',
      confirmPassword: 'New@12345',
    };
    expect(await messages(ResetPasswordDto, valid)).toEqual([]);
    expect(
      await messages(ResetPasswordDto, { ...valid, confirmPassword: 'x' }),
    ).toEqual(['confirmPassword must match password']);
  });

  it('logout flag must be ONLY or ALL', async () => {
    expect(await messages(LogoutDto, { flag: 'ALL' })).toEqual([]);
    expect(await messages(LogoutDto, { flag: 'ONLY' })).toEqual([]);
    expect(await messages(LogoutDto, { flag: 'some' })).toHaveLength(1);
    expect(await messages(LogoutDto, { flag: 1 })).toHaveLength(1);
  });

  it('gmail body needs an id token', async () => {
    expect(await messages(GmailDto, { idToken: 'abc' })).toEqual([]);
    expect(await messages(GmailDto, {})).not.toEqual([]);
  });
});
