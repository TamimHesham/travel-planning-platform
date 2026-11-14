import cookieParser from 'cookie-parser';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as dns from 'node:dns';

import { AppModule } from './app.module';

async function bootstrap() {
  // Development workaround for MongoDB Atlas DNS resolution.
  dns.setServers(['8.8.8.8']);

  const app = await NestFactory.create(AppModule);

  app.use(cookieParser());
  app.setGlobalPrefix('api');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('Travel Planning Platform API')
    .setDescription(
      'Milestone 1 backend API. Log in through POST /api/auth/login ' +
        'using Try it out. Authentication cookies are sent automatically ' +
        'with subsequent requests from the same browser. ' +
        'The admin booking overview currently awaits booking-module integration.',
    )
    .setVersion('1.0')
    .addCookieAuth('access_token')
    .build();

  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: {
      withCredentials: true,
    },
  });

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  console.log(`API: http://localhost:${port}/api`);
  console.log(`Swagger: http://localhost:${port}/api/docs`);
}

bootstrap();