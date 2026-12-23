import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { SecurityService } from './security.service.js';

describe('SecurityService', () => {
  let service: SecurityService;

  beforeEach(async () => {
    const env: Record<string, string> = {
      SALT_ROUND: '4',
      ENCRYPTION_KEY: 'test-secret',
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SecurityService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, fallback?: string) => env[key] ?? fallback,
            getOrThrow: (key: string) => env[key],
          },
        },
      ],
    }).compile();

    service = module.get<SecurityService>(SecurityService);
  });

  it('hashes and compares a password', async () => {
    const hash = await service.hash('Mahmoud@123');
    expect(hash).toMatch(/^\$2b\$04\$/);
    expect(await service.compare('Mahmoud@123', hash)).toBe(true);
    expect(await service.compare('wrong', hash)).toBe(false);
  });

  it('encrypts and decrypts a phone', () => {
    const cipher = service.encrypt('+201142951602');
    expect(cipher).not.toContain('201142951602');
    expect(service.decrypt(cipher)).toBe('+201142951602');
  });

  it('uses a new iv every time', () => {
    expect(service.encrypt('same')).not.toBe(service.encrypt('same'));
  });
});
