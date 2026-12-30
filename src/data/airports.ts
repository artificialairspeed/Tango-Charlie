export interface AirportCoordinate {
  code: string;
  name: string;
  latitude: number;
  longitude: number;
}

export const SEED_AIRPORTS: readonly AirportCoordinate[] = [
  { code: 'KTCL', name: 'Tango City Executive', latitude: 35.41, longitude: -97.61 },
  { code: 'KCDR', name: 'Cedar Plains Regional', latitude: 32.79, longitude: -96.89 },
  { code: 'KMRA', name: 'Mesa Ridge Airport', latitude: 39.62, longitude: -104.77 },
  { code: 'KAVF', name: 'Alpine Valley Field', latitude: 39.18, longitude: -106.92 },
  {
    code: 'KHPT',
    name: 'Harbor Point International',
    latitude: 36.17,
    longitude: -86.61,
  },
  { code: 'KNGA', name: 'Northgate Airport', latitude: 37.59, longitude: -97.37 },
];

export function airportByCode(code: string): AirportCoordinate | undefined {
  const normalizedCode = code.trim().toUpperCase();
  return SEED_AIRPORTS.find((airport) => airport.code === normalizedCode);
}
