import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdatePasswordDto, UpdateProfileDto, UserIdDto } from './user.dto.js';

const messages = async (cls: new () => object, plain: object) =>
  (await validate(plainToInstance(cls, plain))).flatMap((error) =>
    Object.values(error.constraints ?? {}),
  );

describe('User DTOs (class-validator)', () => {
  it('accepts one profile field', async () => {
    expect(await messages(UpdateProfileDto, { username: 'Sara Ali' })).toEqual(
      [],
    );
    expect(await messages(UpdateProfileDto, { gender: 1 })).toEqual([]);
  });

  it('needs at least one profile field', async () => {
    expect(await messages(UpdateProfileDto, {})).toEqual([
      'At least one field must be provided for update.',
    ]);
  });

  it('rejects bad profile values', async () => {
    const result = await messages(UpdateProfileDto, {
      username: 'Sara',
      phone: '1',
      gender: 5,
      DOB: 'yesterday',
    });
    expect(result).toHaveLength(4);
  });

  it('checks the password change body', async () => {
    expect(
      await messages(UpdatePasswordDto, {
        oldPassword: 'Old@12345',
        password: 'New@12345',
        confirmPassword: 'New@12345',
      }),
    ).toEqual([]);
    expect(
      await messages(UpdatePasswordDto, {
        oldPassword: 'Old@12345',
        password: 'New@12345',
        confirmPassword: 'other',
      }),
    ).toEqual(['confirmPassword must match password']);
  });

  it('checks the user id param', async () => {
    expect(
      await messages(UserIdDto, { userId: '65f000000000000000000001' }),
    ).toEqual([]);
    expect(await messages(UserIdDto, { userId: 'abc' })).toEqual([
      'userId must be a mongodb id',
    ]);
  });
});
