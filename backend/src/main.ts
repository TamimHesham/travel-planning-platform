import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import * as dns from 'node:dns';

import { AppModule } from './app.module';

async function bootstrap() {
  // Temporary DNS workaround for MongoDB Atlas
  dns.setServers(['8.8.8.8']);

  const app = await NestFactory.create(AppModule);

  // All endpoints will begin with /api
  app.setGlobalPrefix('api');
  app.use(cookieParser());

  // Validate incoming requests
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Travel Planning Platform API')
    .setDescription('API documentation for the travel planning platform')
    .setVersion('1.0')
    .addBearerAuth()
    .addCookieAuth('access_token')
    .build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, swaggerDocument, {
    useGlobalPrefix: true,
  });

  await app.listen(process.env.PORT ?? 3000);
}

bootstrap();