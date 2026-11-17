import {
  loadReferenceData,
  validateReferenceData,
} from './validate-reference-data';

describe('GEN-12 runtime validation (offline)', () => {
  const valid = () => loadReferenceData();

  it('loads all official non-airport datasets without changing input', () => {
    const data = valid();
    const original = JSON.stringify(data);
    validateReferenceData(data);
    expect(JSON.stringify(data)).toBe(original);
    expect(Object.keys(data).sort()).toEqual([
      'attractions',
      'cities',
      'countries',
    ]);
    expect(Object.values(data).map((records) => records.length)).toEqual([
      8, 8, 8,
    ]);
    expect(
      [...new Set(data.countries.map((country) => country.currency))].sort(),
    ).toEqual(['AED', 'EGP', 'EUR', 'GBP', 'JPY', 'SAR', 'USD']);
  });

  it.each([
    null,
    [],
    'invalid',
    {},
    { countries: null, cities: [], attractions: [] },
  ])('rejects malformed root/datasets: %p', (input) => {
    expect(() => validateReferenceData(input)).toThrow();
  });

  it.each(['countries', 'cities', 'attractions'] as const)(
    'rejects duplicate %s identifiers',
    (key) => {
      const data = valid();
      (data[key] as unknown[]).push(data[key][0]);
      expect(() => validateReferenceData(data)).toThrow('Duplicate');
    },
  );

  it.each([
    ['countries', 'code'],
    ['countries', 'name'],
    ['countries', 'currency'],
    ['cities', 'city_id'],
    ['cities', 'name'],
    ['cities', 'country_code'],
    ['attractions', 'attraction_id'],
    ['attractions', 'name'],
    ['attractions', 'city_id'],
  ] as const)('requires %s.%s', (collection, field) => {
    const data = valid();
    const record = data[collection][0] as unknown as Record<string, unknown>;
    delete record[field];
    expect(() => validateReferenceData(data)).toThrow();
  });

  it.each([undefined, null, 123, '', '   ', ' Egypt '])(
    'rejects invalid required strings: %p',
    (name) => {
      const data = valid();
      Object.assign(data.countries[0], { name });
      expect(() => validateReferenceData(data)).toThrow();
    },
  );

  it.each(['eg', 'EGY', ' E', '12'])(
    'rejects invalid country code %s',
    (code) => {
      const data = valid();
      data.countries[0].code = code;
      expect(() => validateReferenceData(data)).toThrow();
    },
  );

  it.each(['egp', 'EG', '123'])(
    'rejects invalid currency code %s',
    (currency) => {
      const data = valid();
      data.countries[0].currency = currency;
      expect(() => validateReferenceData(data)).toThrow();
    },
  );

  it('rejects null records and unknown fields/datasets', () => {
    const data = valid();
    expect(() => validateReferenceData({ ...data, extra: [] })).toThrow(
      'Unknown dataset',
    );
    Object.assign(data.cities[0], { extra: 'unsupported' });
    expect(() => validateReferenceData(data)).toThrow('Unknown field');
    expect(() =>
      validateReferenceData({ ...valid(), attractions: [null] }),
    ).toThrow('must be an object');
  });

  it('rejects unknown country and city relationships', () => {
    const data = valid();
    data.cities[0].country_code = 'ZZ';
    expect(() => validateReferenceData(data)).toThrow('Unknown country');
    const other = valid();
    other.attractions[0].city_id = 'missing';
    expect(() => validateReferenceData(other)).toThrow('Unknown city');
  });

  it.each([[], undefined, null])(
    'rejects the airports property even when empty: %p',
    (airports) => {
      expect(() => validateReferenceData({ ...valid(), airports })).toThrow(
        'Airport input is not supported',
      );
    },
  );
});
