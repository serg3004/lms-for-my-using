import { apiRequest } from '../apiClient.js';

export type ChangelogLanguage = 'ru' | 'en' | 'kk' | 'zh';
export type ChangelogSection = 'Added' | 'Changed' | 'Fixed' | 'Security';

export type ChangelogEntry = {
  pr: string;
  section: ChangelogSection;
  title: string;
  texts: Record<ChangelogLanguage, string>;
};

export function listChangelog() {
  return apiRequest<{ items: ChangelogEntry[] }>('/changelog');
}

/** Interface language to one of the four languages of an entry; anything else falls back to Russian, like on the server. */
export function changelogLanguage(language: string | undefined): ChangelogLanguage {
  const code = (language ?? '').toLowerCase().slice(0, 2);
  return code === 'en' || code === 'kk' || code === 'zh' ? code : 'ru';
}
