
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import * as dns from 'node:dns';

import { AppModule } from './app.module';

async function bootstrap() {
  // Temporary DNS workaround for MongoDB Atlas
  dns.setServers(['8.8.8.8']);

  const app = await NestFactory.create(AppModule);

  // All API endpoints begin with /api
  app.setGlobalPrefix('api');

  // Validate incoming requests
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Swagger API documentation
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Travel Planning Platform API')
    .setDescription(
      'API documentation for the Travel Planning and Booking Platform',
    )
    .setVersion('1.0')
    .addCookieAuth('access_token')
    .addBearerAuth()
    .build();

  const swaggerDocument = SwaggerModule.createDocument(
    app,
    swaggerConfig,
  );

  SwaggerModule.setup('api/docs', app, swaggerDocument);

  await app.listen(process.env.PORT ?? 3000);
}

bootstrap();
