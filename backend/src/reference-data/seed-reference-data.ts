import 'reflect-metadata';
import { loadReferenceData } from './validate-reference-data';

export async function main() {
  // GEN-12: Validate before loading Nest/Mongoose or reading environment settings.
  const data = loadReferenceData();
  for (const [collection, records] of Object.entries(data))
    console.log(collection + ': ' + records.length + ' records');
  if (!process.argv.includes('--execute')) {
    console.log(
      'DRY RUN: Validation passed. No database connection or changes. Airports are managed by Member 2.',
    );
    return;
  }
  if (process.env.CONFIRM_REFERENCE_SEED !== 'YES') {
    throw new Error('Database writes require explicit confirmation');
  }
  const { NestFactory } = await import('@nestjs/core');
  const { Module } = await import('@nestjs/common');
  const { ConfigModule, ConfigService } = await import('@nestjs/config');
  const { MongooseModule } = await import('@nestjs/mongoose');
  const { ReferenceDataModule } =
    require('./reference-data.module') as typeof import('./reference-data.module');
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
      ReferenceDataModule,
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
