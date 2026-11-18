import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { loadReferenceData } from './validate-reference-data';
import { referenceFixture } from '../../test/helpers/reference-data-test.module';

describe('GEN-12 safe seeding and reference reads (offline models)', () => {
  it('inserts only missing official records, preserves existing records/timestamps and makes reruns no-ops', async () => {
    const fixture = await referenceFixture({
      countries: [],
      cities: [],
      attractions: [],
    });
    try {
      const data = loadReferenceData();
      const original = JSON.stringify(data);
      expect(await fixture.service.seed(data)).toMatchObject({
        mode: 'insert-missing-only',
        inserted: 24,
        alreadyPresent: 0,
      });
      const before = JSON.stringify(fixture.models.map((model) => model.rows));
      expect(await fixture.service.seed(data)).toMatchObject({
        inserted: 0,
        alreadyPresent: 24,
      });
      expect(JSON.stringify(fixture.models.map((model) => model.rows))).toBe(
        before,
      );
      expect(JSON.stringify(data)).toBe(original);
      fixture.models.forEach((model) =>
        expect(model.updateOne).toHaveBeenCalledTimes(8),
      );
      expect(fixture.models[0].updateOne).toHaveBeenCalledWith(
        data.countries[0],
        { $setOnInsert: expect.objectContaining(data.countries[0]) },
        {
          upsert: true,
          runValidators: true,
          setDefaultsOnInsert: true,
          timestamps: false,
        },
      );
      expect(fixture.airport.find).not.toHaveBeenCalled();
      expect(fixture.airport.updateOne).not.toHaveBeenCalled();
    } finally {
      await fixture.module.close();
    }
  });
  it('uses a validated snapshot even if the caller mutates its input during preflight', async () => {
    const fixture = await referenceFixture({
      countries: [],
      cities: [],
      attractions: [],
    });
    try {
      const data = loadReferenceData();
      const find = fixture.models[0].find.getMockImplementation()!;
      fixture.models[0].find.mockImplementationOnce((filter) => {
        const query = find(filter),
          execute = query.exec;
        query.exec = async () => {
          data.cities[0].country_code = 'ZZ';
          return execute();
        };
        return query;
      });
      await fixture.service.seed(data);
      expect(fixture.models[1].rows[0].country_code).toBe('EG');
    } finally {
      await fixture.module.close();
    }
  });

  it('keeps extra existing fields and unrelated identifiers without reconciliation', async () => {
    const fixture = await referenceFixture();
    try {
      fixture.models[0].rows[0].operationalNote = 'preserve';
      fixture.models[0].rows.push({
        code: 'ZZ',
        name: 'Unrelated',
        currency: 'ZZZ',
      });
      expect(await fixture.service.seed(loadReferenceData())).toMatchObject({
        inserted: 0,
        alreadyPresent: 24,
      });
      expect(fixture.models[0].rows[0].operationalNote).toBe('preserve');
      expect(fixture.models[0].rows).toHaveLength(9);
      fixture.models.forEach((model) =>
        expect(model.updateOne).not.toHaveBeenCalled(),
      );
    } finally {
      await fixture.module.close();
    }
  });
  it.each([0, 1, 2])(
    'rejects stored collection %s conflicts before ANY writes',
    async (index) => {
      const fixture = await referenceFixture();
      try {
        fixture.models[0].rows.splice(0, 1); // Would need an insert, but a later conflict must prevent it.
        fixture.models[index].rows[0].name = 'Production value';
        const before = JSON.stringify(
          fixture.models.map((model) => model.rows),
        );
        await expect(
          fixture.service.seed(loadReferenceData()),
        ).rejects.toBeInstanceOf(ConflictException);
        fixture.models.forEach((model) =>
          expect(model.updateOne).not.toHaveBeenCalled(),
        );
        expect(JSON.stringify(fixture.models.map((model) => model.rows))).toBe(
          before,
        );
      } finally {
        await fixture.module.close();
      }
    },
  );
  it('rejects duplicate stored identifiers before writes', async () => {
    const fixture = await referenceFixture();
    try {
      fixture.models[1].rows.push({ ...fixture.models[1].rows[0] });
      await expect(
        fixture.service.seed(loadReferenceData()),
      ).rejects.toBeInstanceOf(ConflictException);
      fixture.models.forEach((model) =>
        expect(model.updateOne).not.toHaveBeenCalled(),
      );
    } finally {
      await fixture.module.close();
    }
  });
  it.each([
    'airport',
    'duplicate',
    'country-relationship',
    'city-relationship',
  ])('validates %s before reads or writes', async (kind) => {
    const fixture = await referenceFixture();
    try {
      const data = loadReferenceData();
      if (kind === 'airport') Object.assign(data, { airports: [] });
      if (kind === 'duplicate') data.cities.push(data.cities[0]);
      if (kind === 'country-relationship') data.cities[0].country_code = 'ZZ';
      if (kind === 'city-relationship') data.attractions[0].city_id = 'missing';
      await expect(fixture.service.seed(data)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      fixture.models.forEach((model) => {
        expect(model.find).not.toHaveBeenCalled();
        expect(model.updateOne).not.toHaveBeenCalled();
      });
    } finally {
      await fixture.module.close();
    }
  });
  it('fails safely on concurrent unique-key collisions without an overwrite fallback', async () => {
    const fixture = await referenceFixture({
      countries: [],
      cities: [],
      attractions: [],
    });
    try {
      fixture.models[0].updateOne.mockRejectedValueOnce(
        Object.assign(new Error('duplicate'), { code: 11000 }),
      );
      await expect(
        fixture.service.seed(loadReferenceData()),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(fixture.models[0].updateOne).toHaveBeenCalledTimes(1);
      expect(fixture.models[1].updateOne).not.toHaveBeenCalled();
    } finally {
      await fixture.module.close();
    }
  });
  it('propagates failures without claiming atomic success; completed inserts are safe to inspect and retry', async () => {
    const fixture = await referenceFixture({
      countries: [],
      cities: [],
      attractions: [],
    });
    try {
      fixture.models[1].updateOne.mockRejectedValueOnce(
        new Error('write failed'),
      );
      await expect(fixture.service.seed(loadReferenceData())).rejects.toThrow(
        'write failed',
      );
      expect(fixture.models[0].rows).toHaveLength(8);
      expect(fixture.models[2].updateOne).not.toHaveBeenCalled();
      expect(await fixture.service.seed(loadReferenceData())).toMatchObject({
        inserted: 16,
        alreadyPresent: 8,
      });
    } finally {
      await fixture.module.close();
    }
  });
  it('lists safe projected country/city/attraction data and exact relationship filters', async () => {
    const fixture = await referenceFixture();
    try {
      fixture.models[0].rows[0].extra = 'not-public';
      const countries = await fixture.service.listCountries();
      expect(countries.items).toHaveLength(8);
      expect(countries.items.map((row) => row.code)).toEqual([
        'AE',
        'DE',
        'EG',
        'FR',
        'GB',
        'JP',
        'SA',
        'US',
      ]);
      expect(JSON.stringify(countries)).not.toContain('not-public');
      expect(
        await fixture.service.listCities({ countryCode: ' eg ' }),
      ).toMatchObject({
        total: 1,
        items: [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }],
      });
      expect(
        await fixture.service.listAttractions({ cityId: ' cairo ' }),
      ).toMatchObject({
        total: 1,
        items: [{ attraction_id: 'att-1', city_id: 'cairo' }],
      });
      expect(fixture.models[1].countDocuments).toHaveBeenCalledWith({
        country_code: 'EG',
      });
      expect(fixture.models[2].countDocuments).toHaveBeenCalledWith({
        city_id: 'cairo',
      });
      fixture.models.forEach((model) =>
        expect(model.updateOne).not.toHaveBeenCalled(),
      );
    } finally {
      await fixture.module.close();
    }
  });
  it('derives unique sorted supported currencies from persisted countries, with no competing currency model', async () => {
    const fixture = await referenceFixture();
    try {
      expect(await fixture.service.listSupportedCurrencies()).toEqual({
        items: ['AED', 'EGP', 'EUR', 'GBP', 'JPY', 'SAR', 'USD'],
        total: 7,
        page: 1,
        pageSize: 10,
        totalPages: 1,
      });
      fixture.models[0].rows.push({
        code: 'ZZ',
        name: 'Extra',
        currency: 'ZZZ',
      });
      expect((await fixture.service.listSupportedCurrencies()).items).toContain(
        'ZZZ',
      );
      expect(fixture.models[0].distinct).toHaveBeenCalledWith('currency');
    } finally {
      await fixture.module.close();
    }
  });
  it('fails closed for corrupt stored currency codes', async () => {
    const fixture = await referenceFixture();
    try {
      fixture.models[0].rows[0].currency = 'invalid';
      await expect(
        fixture.service.listSupportedCurrencies(),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    } finally {
      await fixture.module.close();
    }
  });
  it('uses fixed pagination for every read, including derived currencies and empty pages', async () => {
    const fixture = await referenceFixture();
    try {
      fixture.models[0].rows.splice(
        0,
        Infinity,
        ...Array.from({ length: 23 }, (_, i) => ({
          code: String(i).padStart(2, '0'),
          name: 'Country',
          currency: `A${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`,
        })),
      );
      expect(await fixture.service.listCountries({ page: '2' })).toMatchObject({
        page: 2,
        pageSize: 10,
        total: 23,
        totalPages: 3,
      });
      expect(
        (await fixture.service.listCountries({ page: 2 })).items,
      ).toHaveLength(10);
      expect((await fixture.service.listCountries({ page: 4 })).items).toEqual(
        [],
      );
      expect(
        (await fixture.service.listSupportedCurrencies({ page: 3 })).items,
      ).toHaveLength(3);
      expect(
        (await fixture.service.listCities({ countryCode: 'ZZ' })).total,
      ).toBe(0);
      expect(
        (await fixture.service.listAttractions({ cityId: 'missing' })).items,
      ).toEqual([]);
    } finally {
      await fixture.module.close();
    }
  });
  it.each([
    null,
    [],
    { page: null },
    { page: 0 },
    { page: '1e2' },
    { page: [] },
    { page: Number.MAX_SAFE_INTEGER },
    { limit: 100 },
    { $where: 'bad' },
  ])('rejects unsafe read filters before model access: %p', async (input) => {
    const fixture = await referenceFixture();
    try {
      for (const method of [
        'listCountries',
        'listCities',
        'listAttractions',
        'listSupportedCurrencies',
      ] as const)
        await expect(fixture.service[method](input)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      fixture.models.forEach((model) =>
        expect(model.find).not.toHaveBeenCalled(),
      );
      expect(fixture.models[0].distinct).not.toHaveBeenCalled();
    } finally {
      await fixture.module.close();
    }
  });
});
