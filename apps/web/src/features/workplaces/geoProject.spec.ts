import { describe, expect, it } from 'vitest';

import { MAP_HEIGHT, MAP_WIDTH, project } from './geoProject.js';

const point = (latitude: number, longitude: number, workplace: { latitude: number; longitude: number } | null = null) =>
  ({ latitude, longitude, workplace: workplace ? { id: 'w', name: 'W', ...workplace } : null });

describe('projection of the check map', () => {
  it('keeps every point and workplace inside the frame, north up and east right', () => {
    const items = [point(43.2, 76.9, { latitude: 43.2005, longitude: 76.9 }), point(43.25, 77), point(43.21, 76.95)];
    const map = project(items);
    for (const item of items) {
      for (const [lat, lng] of [[item.latitude, item.longitude], ...(item.workplace ? [[item.workplace.latitude, item.workplace.longitude]] : [])] as [number, number][]) {
        expect(map.x(lng)).toBeGreaterThanOrEqual(0); expect(map.x(lng)).toBeLessThanOrEqual(MAP_WIDTH);
        expect(map.y(lat)).toBeGreaterThanOrEqual(0); expect(map.y(lat)).toBeLessThanOrEqual(MAP_HEIGHT);
      }
    }
    expect(map.y(43.25)).toBeLessThan(map.y(43.2));
    expect(map.x(77)).toBeGreaterThan(map.x(76.9));
  });
  it('survives a single point and never draws a zone smaller than a visible dot', () => {
    const map = project([point(43.2, 76.9)]);
    expect(Number.isFinite(map.x(76.9))).toBe(true);
    expect(map.radius(1)).toBe(7);
    expect(map.radius(5000)).toBeGreaterThan(map.radius(150));
  });
  it('draws a circle round: the same distance east and north is the same length', () => {
    const map = project([point(43.2, 76.9), point(43.3, 77.1)]);
    const north = map.y(43.2) - map.y(43.2 + 0.001);
    const east = map.x(76.9 + 0.001 / Math.cos((43.2 * Math.PI) / 180)) - map.x(76.9);
    expect(east).toBeCloseTo(north, 1);
  });
});
