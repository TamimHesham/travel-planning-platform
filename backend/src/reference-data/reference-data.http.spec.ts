import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import request from 'supertest';
import { referenceFixture } from '../../test/helpers/reference-data-test.module';

describe('GEN-12 public read-only HTTP integration (offline models)', () => {
  let fixture: Awaited<ReturnType<typeof referenceFixture>>;
  let app: INestApplication;
  beforeAll(async () => {
    fixture = await referenceFixture();
    app = fixture.module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useLogger(false);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });
  it.each(['countries', 'cities', 'attractions', 'currencies'])(
    'exposes read-only %s without account authentication',
    async (collection) => {
      const response = await request(app.getHttpServer())
        .get(`/api/reference-data/${collection}`)
        .expect(200);
      expect(response.body.pageSize).toBe(10);
      expect(response.body.page).toBe(1);
      expect(response.body.items.length).toBeGreaterThan(0);
      fixture.models.forEach((model) =>
        expect(model.updateOne).not.toHaveBeenCalled(),
      );
      expect(fixture.airport.find).not.toHaveBeenCalled();
      expect(fixture.airport.updateOne).not.toHaveBeenCalled();
      await request(app.getHttpServer())
        .post(`/api/reference-data/${collection}`)
        .send({})
        .expect(404);
    },
  );
  it('applies relationship filters and returns stable currency identifiers', async () => {
    const cities = await request(app.getHttpServer())
      .get('/api/reference-data/cities')
      .query({ countryCode: 'eg' })
      .expect(200);
    expect(
      cities.body.items.map((row: { city_id: string }) => row.city_id),
    ).toEqual(['cairo']);
    const attractions = await request(app.getHttpServer())
      .get('/api/reference-data/attractions')
      .query({ cityId: 'cairo' })
      .expect(200);
    expect(attractions.body.items[0]).toMatchObject({
      attraction_id: 'att-1',
      city_id: 'cairo',
    });
    const currencies = await request(app.getHttpServer())
      .get('/api/reference-data/currencies')
      .expect(200);
    expect(currencies.body.items).toEqual([
      'AED',
      'EGP',
      'EUR',
      'GBP',
      'JPY',
      'SAR',
      'USD',
    ]);
  });
  it.each([
    { page: 0 },
    { page: '1e2' },
    { page: ['1', '2'] },
    { limit: 100 },
    { $where: 'bad' },
  ])('rejects invalid query values %p', async (query) => {
    await request(app.getHttpServer())
      .get('/api/reference-data/countries')
      .query(query)
      .expect(400);
  });
  it('rejects object/array relationship filters', async () => {
    await request(app.getHttpServer())
      .get('/api/reference-data/cities')
      .query({ countryCode: ['EG', 'US'] })
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/reference-data/attractions')
      .query({ 'cityId[$ne]': 'cairo' })
      .expect(400);
  });
  it('documents reads and no public seeding endpoint', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    for (const path of ['countries', 'cities', 'attractions', 'currencies'])
      expect(
        document.paths[`/api/reference-data/${path}`].get?.responses,
      ).toHaveProperty('200');
    expect(document.paths['/api/reference-data/seed']).toBeUndefined();
    // Member 2's existing routes remain registered without changes.
    expect(document.paths['/api/reference-data/airports']).toBeDefined();
  });
});
