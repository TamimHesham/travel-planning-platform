import cookieParser from 'cookie-parser';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { AppModule } from './app.module';

async function bootstrap() {
  // rawBody is required to verify Stripe webhook signatures
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.use(cookieParser());
  // The Next.js frontend normally proxies /api/* (same origin), but direct
  // browser calls from the configured frontend origin are allowed too.
  app.enableCors({
    origin: (process.env.FRONTEND_URL ?? 'http://localhost:3001').split(',').map((o) => o.trim()),
    credentials: true,
  });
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
      'API documentation for the travel planning and booking platform. ' +
        'Log in through POST /api/auth/login; authentication cookies are sent ' +
        'with subsequent requests from this browser.',
    )
    .setVersion('1.0')
    .addCookieAuth('access_token', { type: 'apiKey', in: 'cookie' }, 'access_token')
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