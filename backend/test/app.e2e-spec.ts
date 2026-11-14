import * as dns from 'node:dns';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { AppModule } from './../src/app.module';

dns.setServers(['8.8.8.8']);

describe('MongoDB connection (e2e)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    const moduleFixture: TestingModule =
      await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  }, 30000);

  it('connects to MongoDB', () => {
    const connection = app!.get<Connection>(getConnectionToken());
    expect(connection.readyState).toBe(1);
  });

  afterAll(async () => {
    await app?.close();
  });
});