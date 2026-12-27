/** The cities a check is attributed to (the nearest one), as in the reference. */
export const CITIES = [
  ['almaty', 43.238, 76.945], ['astana', 51.169, 71.449], ['shymkent', 42.317, 69.59], ['karaganda', 49.806, 73.085], ['aktau', 43.65, 51.15],
  ['atyrau', 47.107, 51.903], ['pavlodar', 52.287, 76.967], ['kostanay', 53.214, 63.624], ['aktobe', 50.283, 57.167], ['semey', 50.411, 80.227],
] as const;

export type CityId = (typeof CITIES)[number][0];

export function nearestCity(latitude: number, longitude: number): CityId {
  const shrink = Math.cos(latitude * (Math.PI / 180));
  const distance = ([, lat, lng]: (typeof CITIES)[number]) => (lat - latitude) ** 2 + ((lng - longitude) * shrink) ** 2;
  return CITIES.reduce((best, city) => (distance(city) < distance(best) ? city : best))[0];
}
