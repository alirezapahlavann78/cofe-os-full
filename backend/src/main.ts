import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';

import { AppModule } from './app.module';


async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);

  const apiPrefix = configService.get<string>('API_PREFIX') ?? 'api';
  const apiVersion = configService.get<string>('API_VERSION') ?? 'v1';
  const globalPrefix = `${apiPrefix}/${apiVersion}`;
  app.setGlobalPrefix(globalPrefix);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // CORS
  app.enableCors({
    origin: true,
    credentials: true,
  });

  // Swagger
  if (configService.get<string>('SWAGGER_ENABLED') === 'true') {
    const swaggerPath = configService.get<string>('SWAGGER_PATH') ?? 'docs';
    const config = new DocumentBuilder()
      .setTitle('Cafe API')
      .setDescription('Cafe Management API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup(swaggerPath, app, document);
  }

  const port = configService.get<number>('PORT') ?? 3000;
  await app.listen(port);
  console.log(`Application running on port ${port}`);
  console.log(`API available at http://localhost:${port}/${globalPrefix}`);
  if (configService.get<string>('SWAGGER_ENABLED') === 'true') {
    console.log(`Swagger docs at http://localhost:${port}/${configService.get<string>('SWAGGER_PATH') ?? 'docs'}`);
  }
}

void bootstrap();