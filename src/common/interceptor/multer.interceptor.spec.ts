import { BadRequestException } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { MulterInterceptor } from './multer.interceptor.js';
import { fileValidation } from '../utils/multer/local.multer.js';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const run = (
  options: Parameters<typeof MulterInterceptor>[0],
  req: Record<string, unknown>,
) => {
  const Interceptor = MulterInterceptor(options);
  const context = { switchToHttp: () => ({ getRequest: () => req }) };
  return new Interceptor().intercept(context as never, {
    handle: () => of('ok'),
  });
};

describe('MulterInterceptor', () => {
  it('lets a real image through', async () => {
    const stream = await run(
      { validation: fileValidation.image },
      { file: { originalname: 'a.png', buffer: png } },
    );
    expect(await lastValueFrom(stream)).toBe('ok');
  });

  it('answers 400 for a missing file', async () => {
    await expect(run({ validation: fileValidation.image }, {})).rejects.toThrow(
      new BadRequestException('File is required'),
    );
  });

  it('answers 400 for a wrong file type', async () => {
    await expect(
      run(
        { validation: fileValidation.image },
        { file: { originalname: 'a.png', buffer: Buffer.from('text') } },
      ),
    ).rejects.toThrow(new BadRequestException('invalid file format'));
  });

  it('allows a missing file when not required', async () => {
    const stream = await run({ isRequired: false }, {});
    expect(await lastValueFrom(stream)).toBe('ok');
  });

  it('creates a separate class on every call', () => {
    const first = MulterInterceptor();
    const second = MulterInterceptor();
    expect(first).not.toBe(second);
  });
});
