import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';

async function bootstrap() {
  // Express Platform
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Global Pipe
  app.useGlobalPipes(new ValidationPipe());

  // Env Config
  const config = app.get(ConfigService);

  // Allow Origins
  const origins = config.get<string>('ORIGINS');
  app.enableCors({ origin: origins ? origins.split(',') : true });

  // Port From Env
  const port = Number(config.get<string>('PORT', '3000'));

  await app.listen(port);
  console.log(`Server running on port ${port}`);
}
await bootstrap();
