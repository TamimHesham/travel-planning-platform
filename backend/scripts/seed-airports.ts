import 'dotenv/config';

import mongoose from 'mongoose';

import {
  mapOfficialAirportRow,
  OfficialAirportDatasetRow,
} from '../src/reference-data/airport-dataset.mapper';
import {
  Airport,
  AirportSchema,
} from '../src/reference-data/schemas/airport.schema';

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

async function seedAirports() {
  const airports = officialAirportRows.map(mapOfficialAirportRow);
  if (!process.argv.includes('--execute')) {
    console.log(`DRY RUN: Validated ${airports.length} airports. No database changes.`);
    return;
  }
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });

  const airportModel =
    mongoose.models[Airport.name] ??
    mongoose.model(Airport.name, AirportSchema);

  await airportModel.init();
  for (const airport of airports) {
    const existing = await airportModel.findOne({ iataCode: airport.iataCode }).lean();
    if (existing && (Object.keys(airport) as (keyof typeof airport)[]).some((key) => existing[key] !== airport[key])) {
      throw new Error(`Existing airport ${airport.iataCode} differs from the dataset`);
    }
  }
  for (const airport of airports) {
    await airportModel.updateOne(
      airport,
      { $setOnInsert: airport },
      { upsert: true, timestamps: false },
    );
  }

  console.log(`Seeded ${officialAirportRows.length} airports.`);
  await mongoose.disconnect();
}

seedAirports().catch(async (error: unknown) => {
  await mongoose.disconnect();
  console.error(error instanceof Error && (error.message === 'MONGODB_URI is required' || error.message.startsWith('Existing airport ')) ? error.message : 'Airport seeding failed');
  process.exitCode = 1;
});
