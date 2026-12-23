import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import { createClient } from 'redis';
import { UserModel } from '../../../model/user.model.js';
import { EmailEvent } from '../../event/email.event.js';
import { UserRepository } from '../../repository/user.repository.js';
import { CacheService } from '../../service/cache.service.js';
import { EmailService } from '../../service/email.service.js';
import { S3Service } from '../../service/s3.service.js';
import { TokenService } from '../../service/token.service.js';
import { SecurityService } from '../security/security.service.js';

// Global Shared Providers
@Global()
@Module({
  imports: [UserModel],
  providers: [
    {
      provide: 'REDIS_CLIENT',
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => {
        const client = createClient({
          url: configService.getOrThrow<string>('REDIS_URI'),
        });
        client.on('error', (error: unknown) =>
          Logger.error(String(error), 'Redis'),
        );
        await client.connect();
        Logger.log('Redis Connected', 'Redis');
        return client;
      },
    },
    CacheService,
    EmailService,
    EmailEvent,
    S3Service,
    UserRepository,
    SecurityService,
    TokenService,
    JwtService,
    OAuth2Client,
  ],
  exports: [
    'REDIS_CLIENT',
    CacheService,
    EmailService,
    EmailEvent,
    S3Service,
    UserRepository,
    SecurityService,
    TokenService,
    JwtService,
    OAuth2Client,
  ],
})
export class SharedAuthModule {}
