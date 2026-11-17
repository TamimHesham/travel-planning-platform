import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import dns from 'node:dns';

import mongoose from 'mongoose';

import {
  mapOfficialAirportRow,
  OfficialAirportDatasetRow,
} from '../src/reference-data/airport-dataset.mapper';
import {
  Airport,
  AirportSchema,
} from '../src/reference-data/schemas/airport.schema';

dns.setServers(['8.8.8.8', '1.1.1.1']);

const officialAirportRows: OfficialAirportDatasetRow[] = [
  {
    iata_code: 'CAI',
    name: 'Cairo International Airport',
    city_id: 'cairo',
    country_code: 'EG',
    time_zone: 'Africa/Cairo',
  },
  {
    iata_code: 'DXB',
    name: 'Dubai International Airport',
    city_id: 'dubai',
    country_code: 'AE',
    time_zone: 'Asia/Dubai',
  },
  {
    iata_code: 'LHR',
    name: 'Heathrow Airport',
    city_id: 'london',
    country_code: 'GB',
    time_zone: 'Europe/London',
  },
  {
    iata_code: 'JFK',
    name: 'John F. Kennedy International Airport',
    city_id: 'new_york',
    country_code: 'US',
    time_zone: 'America/New_York',
  },
  {
    iata_code: 'CDG',
    name: 'Charles de Gaulle Airport',
    city_id: 'paris',
    country_code: 'FR',
    time_zone: 'Europe/Paris',
  },
  {
    iata_code: 'HND',
    name: 'Haneda Airport',
    city_id: 'tokyo',
    country_code: 'JP',
    time_zone: 'Asia/Tokyo',
  },
  {
    iata_code: 'RUH',
    name: 'King Khalid International Airport',
    city_id: 'riyadh',
    country_code: 'SA',
    time_zone: 'Asia/Riyadh',
  },
  {
    iata_code: 'FRA',
    name: 'Frankfurt Airport',
    city_id: 'frankfurt',
    country_code: 'DE',
    time_zone: 'Europe/Berlin',
  },
];

function loadMongoUri(): string {
  const envPath = resolve(process.cwd(), '.env');
  const env = readFileSync(envPath, 'utf8');
  const line = env
    .split(/\r?\n/)
    .find((entry) => entry.trim().startsWith('MONGODB_URI='));

  const uri = line?.slice('MONGODB_URI='.length).trim();
  if (!uri) {
    throw new Error('MONGODB_URI is missing from backend/.env');
  }

  return uri;
}

async function seedAirports() {
  const uri = loadMongoUri();
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });

  const airportModel =
    mongoose.models[Airport.name] ??
    mongoose.model(Airport.name, AirportSchema);

  for (const row of officialAirportRows) {
    const airport = mapOfficialAirportRow(row);
    await airportModel.updateOne(
      { iataCode: airport.iataCode },
      { $set: airport },
      { upsert: true },
    );
  }

  console.log(`Seeded ${officialAirportRows.length} airports.`);
  await mongoose.disconnect();
}

seedAirports().catch(async (error: unknown) => {
  await mongoose.disconnect();
  console.error('Airport seeding failed:', error);
  process.exitCode = 1;
});
