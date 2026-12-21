const EARTH_RADIUS_METERS = 6_371_000;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle distance in whole metres between two points given in degrees. */
export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const dLat = toRadians(bLat - aLat);
  const dLng = toRadians(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(aLat)) * Math.cos(toRadians(bLat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h))));
}

export type GeoState = 'ok' | 'warn' | 'far' | 'unknown';

/**
 * Where a check stands against its workplace: `far` beyond the radius, `warn` inside it with a result below the low threshold,
 * `ok` otherwise; `unknown` when no workplace with a point can be measured against.
 */
export function geoState(distance: number | null, radius: number, percentage: number, lowThreshold: number): GeoState {
  if (distance === null) return 'unknown';
  if (distance > radius) return 'far';
  return percentage < lowThreshold ? 'warn' : 'ok';
}
