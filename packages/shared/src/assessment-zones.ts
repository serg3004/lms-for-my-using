type Zone = { shape: 'rect' | 'ellipse' | 'polygon'; x: number; y: number; width: number; height: number; points?: { x: number; y: number }[] };

/** Whether a point (percentages of the picture) lies inside a zone as it is drawn: a box, the oval in it or the outline kept in it. */
export function zoneContains(zone: Zone, point: { x: number; y: number }): boolean {
  if (zone.width <= 0 || zone.height <= 0) return false;
  // The point inside the zone's own box, again in percentages: a polygon keeps its corners this way.
  const x = ((point.x - zone.x) / zone.width) * 100;
  const y = ((point.y - zone.y) / zone.height) * 100;
  if (x < 0 || x > 100 || y < 0 || y > 100) return false;
  if (zone.shape === 'rect') return true;
  if (zone.shape === 'ellipse') return ((x - 50) / 50) ** 2 + ((y - 50) / 50) ** 2 <= 1;
  const corners = zone.points ?? [];
  // Ray casting: an odd number of edges to the right of the point means inside.
  return corners.reduce((inside, corner, index) => {
    const before = corners[(index + corners.length - 1) % corners.length]!;
    const crosses = (corner.y > y) !== (before.y > y) && x < ((before.x - corner.x) * (y - corner.y)) / (before.y - corner.y) + corner.x;
    return crosses ? !inside : inside;
  }, false);
}
