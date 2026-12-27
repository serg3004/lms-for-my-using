import type { GeoPoint } from '../../shared/api/workplaces.js';

export const MAP_WIDTH = 800;
export const MAP_HEIGHT = 542;
const METERS_PER_DEGREE = 111_000;

export type Projection = {
  x: (longitude: number) => number;
  y: (latitude: number) => number;
  radius: (meters: number) => number;
  /** Is the place inside the part of the world the picture was fitted to. */
  contains: (latitude: number, longitude: number) => boolean;
};

/**
 * A flat picture of the places of the checks: a point of the map is a longitude/latitude pair scaled to the frame, with the
 * east-west distance shortened by the cosine of the latitude so that a circle of «150 m» stays round. No map tiles are
 * loaded (the page lets in no outside host); the workplaces' own circles give the places their meaning.
 */
export function project(points: Pick<GeoPoint, 'latitude' | 'longitude'>[]): Projection {
  const lats = points.map((item) => item.latitude);
  const lngs = points.map((item) => item.longitude);
  let south = Math.min(...lats);
  let north = Math.max(...lats);
  let west = Math.min(...lngs);
  let east = Math.max(...lngs);
  const padLat = Math.max((north - south) * 0.12, 0.02);
  const padLng = Math.max((east - west) * 0.12, 0.03);
  south -= padLat; north += padLat; west -= padLng; east += padLng;
  const k = Math.cos(((south + north) / 2) * (Math.PI / 180));
  const scale = Math.min(MAP_WIDTH / ((east - west) * k), MAP_HEIGHT / (north - south));
  const offsetX = (MAP_WIDTH - (east - west) * k * scale) / 2;
  const offsetY = (MAP_HEIGHT - (north - south) * scale) / 2;
  return {
    x: (longitude) => offsetX + (longitude - west) * k * scale,
    y: (latitude) => offsetY + (north - latitude) * scale,
    radius: (meters) => Math.max(7, (meters / METERS_PER_DEGREE) * scale),
    contains: (latitude, longitude) => latitude > south && latitude < north && longitude > west && longitude < east,
  };
}
