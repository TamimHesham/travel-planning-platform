import 'reflect-metadata';
import { loadReferenceData } from './validate-reference-data';

export async function main() {
  // GEN-12: Validate before loading Nest/Mongoose or reading environment settings.
  const data = loadReferenceData();
  for (const [collection, records] of Object.entries(data))
    console.log(collection + ': ' + records.length + ' records');
  if (!process.argv.includes('--execute')) {
    console.log(
      'DRY RUN: Validation passed. No database connection or changes. Use npm run seed:airports to validate airport records.',
    );
    return;
  }
  if (process.env.CONFIRM_REFERENCE_SEED !== 'YES') {
    throw new Error('Database writes require explicit confirmation');
  }
  const { NestFactory } = await import('@nestjs/core');
  const { Module } = await import('@nestjs/common');
  const { ConfigModule, ConfigService } = await import('@nestjs/config');
  const { MongooseModule, getModelToken } = await import('@nestjs/mongoose');
  // Register ONLY Task 8 schemas. Importing the shared ReferenceDataModule here
  // would also initialize Member 2's Airport model/collection/indexes.
  const { Country, CountrySchema } =
    require('./schemas/country.schema') as typeof import('./schemas/country.schema');
  const { City, CitySchema } =
    require('./schemas/city.schema') as typeof import('./schemas/city.schema');
  const { Attraction, AttractionSchema } =
    require('./schemas/attraction.schema') as typeof import('./schemas/attraction.schema');
  const { ReferenceDataService } =
    require('./reference-data.service') as typeof import('./reference-data.service');
  @Module({
    imports: [
      ConfigModule.forRoot({ isGlobal: true }),
      MongooseModule.forRootAsync({
        inject: [ConfigService],
        useFactory: (config: InstanceType<typeof ConfigService>) => ({
          uri: config.getOrThrow<string>('MONGODB_URI'),
        }),
      }),
      MongooseModule.forFeature([
        { name: Country.name, schema: CountrySchema },
        { name: City.name, schema: CitySchema },
        { name: Attraction.name, schema: AttractionSchema },
      ]),
    ],
    providers: [
      ReferenceDataService,
      // Required constructor token, never used by seed(). No Airport model.
      { provide: getModelToken('Airport'), useValue: Object.freeze({}) },
    ],
  })
  class ReferenceSeedModule {}
  const app = await NestFactory.createApplicationContext(ReferenceSeedModule, {
    logger: false,
  });
  try {
    console.log(await app.get(ReferenceDataService).seed(data));
  } finally {
    await app.close();
  }
}

if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  void main().catch(() => {
    console.error(
      'GEN-12 seeding failed. Check validation, explicit approval and local configuration.',
    );
    process.exitCode = 1;
  });
}
