const MAX_LEVEL = 3;

/** Stage 27.8: the next required level when a matrix cell is pressed: 0 -> 1 -> 2 -> 3 -> 0. */
export function nextCompetencyLevel(level: number): number {
  return level >= MAX_LEVEL ? 0 : level + 1;
}
