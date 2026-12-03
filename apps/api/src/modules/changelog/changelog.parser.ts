export const changelogLanguages = ['ru', 'en', 'kk', 'zh'] as const;
export type ChangelogLanguage = (typeof changelogLanguages)[number];
export type ChangelogSection = 'Added' | 'Changed' | 'Fixed' | 'Security';

export type ChangelogEntry = {
  /** Pull request number or range, as written in the file ("602", "546–596"). */
  pr: string;
  section: ChangelogSection;
  title: string;
  texts: Record<ChangelogLanguage, string>;
};

const headingPattern = /^## PR (\d+(?:[–-]\d+)?(?:, \d+(?:[–-]\d+)?)*) · (Added|Changed|Fixed|Security) · (\S.*)$/u;
const linePattern = /^- (RU|EN|KK|ZH) · (\S.*)$/u;

/**
 * Reads CHANGELOG.md. An entry that is not in the documented format (or lacks a language) is skipped, never half shown:
 * the format itself is enforced in CI by `scripts/changelog.test.mjs`.
 */
export function parseChangelog(text: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = [];
  let current: { pr: string; section: ChangelogSection; title: string; texts: Partial<Record<ChangelogLanguage, string>> } | null = null;

  const finish = () => {
    if (current && changelogLanguages.every((language) => current?.texts[language])) {
      entries.push({ pr: current.pr, section: current.section, title: current.title, texts: current.texts as Record<ChangelogLanguage, string> });
    }
    current = null;
  };

  for (const line of text.split(/\r?\n/u)) {
    if (line.startsWith('## ')) {
      finish();
      const match = headingPattern.exec(line);
      if (match) current = { pr: match[1]!, section: match[2] as ChangelogSection, title: match[3]!, texts: {} };
      continue;
    }
    const lineMatch = current ? linePattern.exec(line) : null;
    if (current && lineMatch) {
      const language = lineMatch[1]!.toLowerCase() as ChangelogLanguage;
      current.texts[language] = lineMatch[2]!;
    }
  }
  finish();
  return entries;
}
