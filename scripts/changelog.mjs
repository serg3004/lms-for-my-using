import { readFileSync } from 'node:fs';

export const sections = ['Added', 'Changed', 'Fixed', 'Security'];
export const languages = ['RU', 'EN', 'KK', 'ZH'];

const headingPattern = /^## PR (\d+(?:[–-]\d+)?(?:, \d+(?:[–-]\d+)?)*) · (Added|Changed|Fixed|Security) · (\S.*)$/u;
const linePattern = /^- (RU|EN|KK|ZH) · (\S.*)$/u;

// Patterns for what must never be written into a changelog: addresses, phone numbers, links with a token and key-like strings.
const forbidden = [
  { name: 'email address', pattern: /[\w.+-]+@[\w-]+\.[\w.-]+/u },
  { name: 'phone number', pattern: /\+?\d[\d\s()-]{9,}\d/u },
  { name: 'link with a token or password', pattern: /[?&](?:token|key|secret|password|code)=/iu },
  { name: 'secret-like string', pattern: /\b(?:sk|pk|xox[a-z]|ghp|gho|ghs|AKIA)[-_A-Za-z0-9]{16,}\b/u },
  { name: 'long hexadecimal or base64 string', pattern: /\b[A-Fa-f0-9]{32,}\b|\b[A-Za-z0-9+/]{40,}={0,2}(?![A-Za-z0-9+/=])/u },
];

/** Parses the text and returns { entries, errors }. An entry is { prs, section, title, texts: { RU, EN, KK, ZH } }. */
export function parseChangelog(text) {
  const entries = [];
  const errors = [];
  let current = null;
  const finish = () => {
    if (!current) return;
    for (const language of languages) {
      if (!current.texts[language]) errors.push(`${current.label}: no ${language} line`);
    }
    entries.push(current);
    current = null;
  };

  text.split(/\r?\n/u).forEach((line, index) => {
    const where = `line ${index + 1}`;
    if (line.startsWith('## ')) {
      finish();
      const match = headingPattern.exec(line);
      if (!match) {
        errors.push(`${where}: heading must be "## PR <number> · <Added|Changed|Fixed|Security> · <title>": ${line}`);
        current = { prs: '', section: '', title: line, label: where, texts: {} };
        return;
      }
      current = { prs: match[1], section: match[2], title: match[3], label: `PR ${match[1]}`, texts: {} };
      return;
    }
    if (!current) return;
    if (line.trim() === '') return;
    const lineMatch = linePattern.exec(line);
    if (!lineMatch) {
      errors.push(`${current.label}: ${where} is not a "- <RU|EN|KK|ZH> · text" line: ${line}`);
      return;
    }
    if (current.texts[lineMatch[1]]) errors.push(`${current.label}: ${lineMatch[1]} is written twice`);
    current.texts[lineMatch[1]] = lineMatch[2];
  });
  finish();

  for (const entry of entries) {
    for (const [language, value] of Object.entries(entry.texts)) {
      for (const { name, pattern } of forbidden) {
        if (pattern.test(value)) errors.push(`${entry.label}: ${language} text contains a ${name}`);
      }
    }
  }
  if (entries.length === 0) errors.push('no entries found');
  return { entries, errors };
}

export function readChangelog(path = new URL('../CHANGELOG.md', import.meta.url)) {
  return parseChangelog(readFileSync(path, 'utf8'));
}
