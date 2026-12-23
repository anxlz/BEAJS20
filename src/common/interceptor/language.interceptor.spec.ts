import { lastValueFrom, of } from 'rxjs';
import { LanguageEnum } from '../enum/security.enum.js';
import { LanguageInterceptor } from './language.interceptor.js';

const run = async (headers: Record<string, string>, type = 'http') => {
  const req: Record<string, unknown> = { headers };
  const context = {
    getType: () => type,
    switchToHttp: () => ({ getRequest: () => req }),
  };
  const result = await lastValueFrom(
    new LanguageInterceptor().intercept(context as never, {
      handle: () => of('next'),
    }),
  );
  return { req, result };
};

describe('LanguageInterceptor', () => {
  it('reads the accept-language header', async () => {
    const { req, result } = await run({ 'accept-language': 'ar' });
    expect(req.language).toBe(LanguageEnum.AR);
    expect(result).toBe('next');
  });

  it('uses the first language and ignores the region', async () => {
    const { req } = await run({ 'accept-language': 'AR-EG,en;q=0.8' });
    expect(req.language).toBe(LanguageEnum.AR);
  });

  it('falls back to english', async () => {
    expect((await run({})).req.language).toBe(LanguageEnum.EN);
    expect((await run({ 'accept-language': 'fr' })).req.language).toBe(
      LanguageEnum.EN,
    );
  });

  it('skips other context types', async () => {
    const { req, result } = await run({ 'accept-language': 'ar' }, 'ws');
    expect(req.language).toBeUndefined();
    expect(result).toBe('next');
  });
});
