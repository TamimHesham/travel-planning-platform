export interface OfficialAirportDatasetRow {
  iata_code: string;
  name: string;
  city_id: string;
  country_code: string;
  time_zone: string;
}

export interface AirportDocumentFields {
  iataCode: string;
  name: string;
  city: string;
  country: string;
  timeZone: string;
}

export function mapOfficialAirportRow(
  row: OfficialAirportDatasetRow,
): AirportDocumentFields {
  return {
    iataCode: row.iata_code.trim().toUpperCase(),
    name: row.name.trim(),
    city: row.city_id.trim(),
    country: row.country_code.trim().toUpperCase(),
    timeZone: row.time_zone.trim(),
  };
}
