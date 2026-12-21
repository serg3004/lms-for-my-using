import { distanceMeters, geoState } from './geo-distance.js';

describe('distance between two points', () => {
  it('is zero for the same point and about 111 km for a degree of latitude', () => {
    expect(distanceMeters(43.2, 76.9, 43.2, 76.9)).toBe(0);
    expect(distanceMeters(43, 76, 44, 76)).toBeGreaterThan(111_000);
    expect(distanceMeters(43, 76, 44, 76)).toBeLessThan(111_400);
  });
  it('is the same in both directions and shrinks east-west with the latitude', () => {
    expect(distanceMeters(10, 10, 11, 12)).toBe(distanceMeters(11, 12, 10, 10));
    expect(distanceMeters(60, 0, 60, 1)).toBeLessThan(distanceMeters(0, 0, 0, 1) / 1.9);
  });
});

describe('state of a check against its workplace', () => {
  it('has no state without a workplace to measure against', () => {
    expect(geoState(null, 150, 10, 70)).toBe('unknown');
  });
  it('is far beyond the radius, whatever the result', () => {
    expect(geoState(151, 150, 100, 70)).toBe('far');
  });
  it('is a warning inside the zone with a low result and good otherwise', () => {
    expect(geoState(150, 150, 69, 70)).toBe('warn');
    expect(geoState(150, 150, 70, 70)).toBe('ok');
    expect(geoState(0, 150, 100, 70)).toBe('ok');
  });
});
