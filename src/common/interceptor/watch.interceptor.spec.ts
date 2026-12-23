import { Logger } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { WatchInterceptor } from './watch.interceptor.js';

class DemoController {}
const handlers = { slow: () => 1 };

describe('WatchInterceptor', () => {
  it('logs the request and the execution time', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const context = {
      getType: () => 'http',
      getClass: () => DemoController,
      getHandler: () => handlers.slow,
      switchToHttp: () => ({
        getRequest: () => ({ method: 'GET', originalUrl: '/demo/slow' }),
      }),
    };

    const result = await lastValueFrom(
      new WatchInterceptor().intercept(context as never, {
        handle: () => of('value'),
      }),
    );

    expect(result).toBe('value');
    expect(log).toHaveBeenNthCalledWith(
      1,
      '[http] GET /demo/slow -> DemoController.slow',
    );
    expect(log.mock.calls[1][0]).toMatch(
      /^DemoController\.slow Execution time: \d+ms$/,
    );
    log.mockRestore();
  });
});
