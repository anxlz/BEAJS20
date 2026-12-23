import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ContactDto, QueryDto, UpdateProfileDto } from './validation.dto.js';

const messages = async (cls: new () => object, plain: object) =>
  (await validate(plainToInstance(cls, plain))).flatMap((error) =>
    Object.values(error.constraints ?? {}),
  );

describe('Demo DTOs', () => {
  it('ValidateIf checks email only when type is email', async () => {
    expect(
      await messages(ContactDto, { type: 'email', email: 'a@b.com' }),
    ).toEqual([]);
    expect(await messages(ContactDto, { type: 'email' })).toEqual([
      'email must be an email',
    ]);
    expect(
      await messages(ContactDto, { type: 'phone', phone: '+201142951602' }),
    ).toEqual([]);
  });

  it('Transform turns the flag string into a boolean', async () => {
    const dto = plainToInstance(QueryDto, { flag: 'true' });
    expect(dto.flag).toBe(true);
    expect(await validate(dto)).toHaveLength(0);
    expect(await messages(QueryDto, { flag: 'maybe' })).toEqual([
      'flag must be a boolean value',
    ]);
  });

  it('AtLeastOneField needs one value', async () => {
    expect(await messages(UpdateProfileDto, {})).toEqual([
      'At least one field must be provided for update.',
    ]);
    expect(await messages(UpdateProfileDto, { username: 'Sara Ali' })).toEqual(
      [],
    );
  });
});
