import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { ReferenceDataModule } from '../../src/reference-data/reference-data.module';
import { ReferenceDataService } from '../../src/reference-data/reference-data.service';
import { loadReferenceData } from '../../src/reference-data/validate-reference-data';
type Row = Record<string, any>;
export function referenceModel(initial: Row[] = []) {
  const rows = initial.map((row) => ({ ...row }));
  const model = {
    rows,
    select: jest.fn(),
    sort: jest.fn(),
    skip: jest.fn(),
    limit: jest.fn(),
    find: jest.fn((filter: Row) => {
      let offset = 0,
        limit = Infinity,
        sort: Row = {};
      const query = {
        select: (value: Row) => {
          model.select(value);
          return query;
        },
        sort: (value: Row) => {
          sort = value;
          model.sort(value);
          return query;
        },
        skip: (value: number) => {
          offset = value;
          model.skip(value);
          return query;
        },
        limit: (value: number) => {
          limit = value;
          model.limit(value);
          return query;
        },
        lean: () => query,
        exec: async () =>
          rows
            .filter((row) => match(row, filter))
            .sort((a, b) => {
              for (const [key, direction] of Object.entries(sort)) {
                const delta =
                  String(a[key] ?? '').localeCompare(String(b[key] ?? '')) *
                  Number(direction);
                if (delta) return delta;
              }
              return 0;
            })
            .slice(offset, offset + limit),
      };
      return query;
    }),
    countDocuments: jest.fn((filter: Row) => ({
      exec: async () => rows.filter((row) => match(row, filter)).length,
    })),
    distinct: jest.fn((field: string) => ({
      exec: async () => [...new Set(rows.map((row) => row[field]))],
    })),
    updateOne: jest.fn(async (filter: Row, update: Row, options: Row) => {
      expect(options.timestamps).toBe(false);
      expect(update).not.toHaveProperty('$set');
      const exists = rows.find((row) => match(row, filter));
      if (exists) return { upsertedCount: 0 };
      rows.push({ ...update.$setOnInsert });
      return { upsertedCount: 1 };
    }),
  };
  return model;
}
function match(row: Row, filter: Row) {
  return Object.entries(filter).every(([key, value]) =>
    value && typeof value === 'object' && '$in' in value
      ? value.$in.includes(row[key])
      : row[key] === value,
  );
}
export async function referenceFixture(data = loadReferenceData()) {
  const models = [
    referenceModel(data.countries),
    referenceModel(data.cities),
    referenceModel(data.attractions),
  ];
  const airport = { find: jest.fn(), updateOne: jest.fn() };
  const builder = Test.createTestingModule({ imports: [ReferenceDataModule] });
  ['Country', 'City', 'Attraction'].forEach((name, i) =>
    builder.overrideProvider(getModelToken(name)).useValue(models[i]),
  );
  builder.overrideProvider(getModelToken('Airport')).useValue(airport);
  const module = await builder.compile();
  return { module, models, airport, service: module.get(ReferenceDataService) };
}
