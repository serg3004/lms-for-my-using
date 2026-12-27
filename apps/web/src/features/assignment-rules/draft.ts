/** A rule is only sent when it has a name, at least one course and a term of 1–365 days. */
export function isDraftReady(draft: { name: string; courseIds: string[]; dueDays: number }): boolean {
  return draft.name.trim().length > 0 && draft.courseIds.length > 0 && Number.isInteger(draft.dueDays) && draft.dueDays >= 1 && draft.dueDays <= 365;
}
