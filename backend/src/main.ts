import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { abortOnError: false, bufferLogs: true });
  const config = app.get(ConfigService);
  const prefix = `${config.get('API_PREFIX')}/${config.get('API_VERSION')}`;
  const origins = config.getOrThrow<string[]>('CORS_ORIGINS');
  app.setGlobalPrefix(prefix);
  app.enableShutdownHooks();
  app.enableCors({
    origin: origins,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Cafe-Client', 'X-Cafe-Id'],
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const origin = req.headers.origin;
    // Cookie writes require a non-simple header and an explicitly trusted browser origin.
    if (
      (origin && !origins.includes(origin)) ||
      (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
        (origin || req.headers.cookie || req.get('X-Cafe-Client')) &&
        (!origin || req.get('X-Cafe-Client') !== 'web'))
    ) {
      res
        .status(403)
        .json({ message: 'Access denied', statusCode: 403, timestamp: new Date().toISOString() });
      return;
    }
    next();
  });
  if (config.get('SWAGGER_ENABLED') === 'true' && config.get('NODE_ENV') !== 'production') {
    const doc = new DocumentBuilder().setTitle('Cafe API').setVersion('1.0').addBearerAuth().build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, doc));
  }
  await app.listen(
    config.getOrThrow<number>('PORT'),
    config.get('NODE_ENV') === 'test' ? '127.0.0.1' : '0.0.0.0',
  );
  Logger.log('Cafe API ready');
}
void bootstrap().catch(() => {
  process.stderr.write('API startup failed. Check environment and database configuration.\n');
  process.exit(1);
});
