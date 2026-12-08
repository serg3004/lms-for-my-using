import { remediation } from './code-hygiene-dangerous-constructs.mjs';

export const exceptionsPath = 'scripts/code-hygiene-exceptions.json';
const locales = ['RU', 'EN', 'KK', 'ZH'];

function key({ pattern, path, fingerprint }) {
  return JSON.stringify([pattern, path, fingerprint]);
}

const policyMessages = {
  invalid: {
    RU: 'Исправьте формат эталона исключений и укажите причину на четырёх языках и дату пересмотра.',
    EN: 'Correct the exception inventory format and give a reason in all four languages and a review date.',
    KK: 'Ерекшеліктер эталонының пішімін түзетіп, себебін төрт тілде және қайта қарау күнін көрсетіңіз.',
    ZH: '请修正例外清单格式，并填写四种语言的原因及复审日期。',
  },
  grown: {
    RU: 'Удалите добавленное исключение или восстановите прежнюю дату пересмотра.',
    EN: 'Remove the added exception or restore the previous review date.',
    KK: 'Қосылған ерекшелікті жойыңыз немесе бұрынғы қайта қарау күнін қалпына келтіріңіз.',
    ZH: '请移除新增的例外，或恢复原复审日期。',
  },
  stale: {
    RU: 'Удалите исключение для исчезнувшего выражения из эталона.',
    EN: 'Remove the exception for the missing expression from the inventory.',
    KK: 'Жойылған өрнектің ерекшелігін эталоннан өшіріңіз.',
    ZH: '请从清单中删除已不存在的表达式对应的例外。',
  },
};

function policyProblem(code, entry = {}) {
  return { code, path: entry.path ?? exceptionsPath, fingerprint: entry.fingerprint, remediation: policyMessages[code] };
}

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function indexExceptions(policy, issues) {
  const index = new Map();
  if (policy?.version !== 1 || !Array.isArray(policy.entries)) {
    issues.push(policyProblem('invalid'));
    return index;
  }
  for (const group of policy.entries) {
    if (!group?.path || typeof group.path !== 'string' || !Object.hasOwn(remediation, group.pattern)
      || !isDate(group.reviewOn) || !locales.every((locale) => typeof group.reason?.[locale] === 'string' && group.reason[locale].trim())
      || !Array.isArray(group.fingerprints) || group.fingerprints.length === 0) {
      issues.push(policyProblem('invalid', group ?? {}));
      continue;
    }
    const { fingerprints, ...details } = group;
    for (const fingerprint of fingerprints) {
      const entry = { ...details, fingerprint };
      const identity = key(entry);
      if (typeof fingerprint !== 'string' || !/^[a-f\d]{64}$/.test(fingerprint) || index.has(identity)) {
        issues.push(policyProblem('invalid', entry));
      } else {
        index.set(identity, entry);
      }
    }
  }
  return index;
}

export function applyExceptions(findings, policy, { base, today = new Date().toISOString().slice(0, 10) } = {}) {
  const issues = [];
  const current = indexExceptions(policy, issues);
  if (base !== undefined) {
    const previous = indexExceptions(base, issues);
    for (const [identity, entry] of current) {
      const existing = previous.get(identity);
      if (!existing || entry.reviewOn > existing.reviewOn) issues.push(policyProblem('grown', entry));
    }
  }
  const unmatched = new Map(current);
  const checked = findings.map((finding) => {
    if (!finding.fingerprint) return finding;
    const identity = key(finding);
    const entry = unmatched.get(identity);
    if (!entry) return finding;
    unmatched.delete(identity);
    if (entry.reviewOn < today) return { ...finding, expiredReview: entry.reviewOn };
    return { ...finding, severity: 'informational', exception: { reason: entry.reason, reviewOn: entry.reviewOn } };
  });
  for (const entry of unmatched.values()) issues.push(policyProblem('stale', entry));
  return { findings: checked, issues };
}
