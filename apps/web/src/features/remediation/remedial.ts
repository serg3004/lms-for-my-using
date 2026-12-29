/** Plan 28.11 (1): the lesson a test gives after a failed attempt. */
export type TestRemedial = { longreadId: string | null; topics: Record<string, string>; dueDays: number; recheck: boolean };

export const emptyTestRemedial = (): TestRemedial => ({ longreadId: null, topics: {}, dueDays: 7, recheck: true });

export const lessonDays = (value: string) => Math.min(365, Math.max(1, Math.round(Number(value)) || 1));

type Saved = { remedial?: TestRemedial | null };

/** The setting the editor starts from: the draft when there is one. */
export const savedRemedial = (document: { assessment: Saved; draft: { settings: Saved } | null } | null) =>
  document?.draft?.settings.remedial ?? document?.assessment.remedial ?? undefined;

/** A test nobody set a lesson for sends nothing about it. */
export const remedialSetting = (remedial: TestRemedial | undefined) => (remedial ? { remedial } : {});
