import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { LanguageInterceptor } from './common/interceptor/language.interceptor.js';
import { ResponseInterceptor } from './common/interceptor/response.interceptor.js';
import { SharedAuthModule } from './common/module/auth/auth.module.js';
import { AuthenticationModule } from './modules/authentication/authentication.module.js';
import { DemoModule } from './modules/demo/demo.module.js';
import { ProductsModule } from './modules/product/products.module.js';
import { UserModule } from './modules/user/user.module.js';

@Module({
  imports: [
    // Env Config
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: `.env.${process.env.NODE_ENV ?? 'development'}`,
    }),

    // Database Config
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('DB_URI'),
        onConnectionCreate: (connection) => {
          connection.on('connected', () =>
            Logger.log('Database Connected', 'Mongoose'),
          );
        },
      }),
    }),

    // Shared Global Module
    SharedAuthModule,

    // Feature Modules
    AuthenticationModule,
    UserModule,
    ProductsModule,
    DemoModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Global Interceptors
    { provide: APP_INTERCEPTOR, useClass: LanguageInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
  ],
})
export class AppModule {}
