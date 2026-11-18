import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// GEN-12: Airports are exclusively owned and seeded by Member 2.
export interface ReferenceSeedData {
  countries: { code: string; name: string; currency: string }[];
  cities: { city_id: string; name: string; country_code: string }[];
  attractions: { attraction_id: string; name: string; city_id: string }[];
}

function object(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(label + ' must be an object');
  }
  return value as Record<string, unknown>;
}

function text(
  record: Record<string, unknown>,
  field: string,
  label: string,
): string {
  const value = record[field];
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) {
    throw new Error(
      label + '.' + field + ' must be a non-empty, trimmed string',
    );
  }
  return value;
}

// GEN-12: Reject noncanonical input rather than silently changing official data.
export function validateReferenceData(
  input: unknown,
): asserts input is ReferenceSeedData {
  const data = object(input, 'Reference data');
  if ('airports' in data) {
    throw new Error(
      "GEN-12: Airport input is not supported; use Member 2's airport seeder",
    );
  }
  const fields = {
    countries: ['code', 'name', 'currency'],
    cities: ['city_id', 'name', 'country_code'],
    attractions: ['attraction_id', 'name', 'city_id'],
  } as const;
  for (const key of Object.keys(data)) {
    if (!Object.hasOwn(fields, key)) throw new Error('Unknown dataset: ' + key);
  }
  for (const collection of ['countries', 'cities', 'attractions'] as const) {
    const records = data[collection];
    if (!Array.isArray(records))
      throw new Error('Missing or invalid dataset: ' + collection);
    const identifiers = new Set<string>();
    for (const [index, value] of records.entries()) {
      const label = collection + '[' + index + ']';
      const record = object(value, label);
      for (const key of Object.keys(record)) {
        if (!(fields[collection] as readonly string[]).includes(key)) {
          throw new Error('Unknown field: ' + label + '.' + key);
        }
      }
      for (const field of fields[collection]) text(record, field, label);
      const id = text(record, fields[collection][0], label);
      if (identifiers.has(id))
        throw new Error('Duplicate identifier in ' + label);
      identifiers.add(id);
      for (const field of ['code', 'country_code', 'currency']) {
        if (field in record) {
          const pattern = field === 'currency' ? /^[A-Z]{3}$/ : /^[A-Z]{2}$/;
          if (!pattern.test(text(record, field, label))) {
            throw new Error('Invalid format: ' + label + '.' + field);
          }
        }
      }
    }
  }
  const validated = input as ReferenceSeedData;
  const countries = new Set(validated.countries.map((country) => country.code));
  const cities = new Set(validated.cities.map((city) => city.city_id));
  for (const city of validated.cities) {
    if (!countries.has(city.country_code))
      throw new Error('Unknown country for city: ' + city.city_id);
  }
  for (const attraction of validated.attractions) {
    if (!cities.has(attraction.city_id))
      throw new Error(
        'Unknown city for attraction: ' + attraction.attraction_id,
      );
  }
}

export function loadReferenceData(): ReferenceSeedData {
  const data: unknown = JSON.parse(
    readFileSync(resolve(typeof __dirname === 'undefined' ? resolve(process.cwd(), 'src/reference-data') : __dirname, 'data/reference-seed-data.json'), 'utf8'),
  );
  validateReferenceData(data);
  return data;
}

if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  try {
    const data = loadReferenceData();
    console.log('GEN-12 reference data validation successful.');
    for (const [collection, records] of Object.entries(data))
      console.log(collection + ': ' + records.length + ' records');
  } catch {
    console.error(
      'GEN-12 validation failed. Check the dataset and validation rules.',
    );
    process.exitCode = 1;
  }
}
