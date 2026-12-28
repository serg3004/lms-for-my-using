import { ownNotice, type CustomTexts } from '../../common/custom-texts.js';
import type { EscalationEvent } from './escalation.schemas.js';

type MessageLocale = 'ru' | 'en' | 'kk' | 'zh';

export function resolveMessageLocale(locale: string | null | undefined): MessageLocale {
  const code = (locale ?? '').toLowerCase().slice(0, 2);
  return code === 'en' || code === 'kk' || code === 'zh' ? code : 'ru';
}

type EscalationFacts = { name: string; title: string; date: string; score: number | null };

const day = (value: Date | string) => new Date(value).toISOString().slice(0, 10);
export const dateText = day;

type Make = (facts: EscalationFacts) => string;
const texts: Record<MessageLocale, Record<EscalationEvent, Make>> = {
  ru: {
    overdue: ({ name, title, date }) => `Просрочено обучение: ${name}, курс «${title}», срок был ${date}`,
    missed: ({ name, title, date }) => `Проверка не проведена вовремя: ${name}, «${title}», по плану ${date}`,
    viol: ({ name, title, score }) => `Серьёзное нарушение в проверке: ${name}, «${title}», результат ${score ?? 0}%`,
    cert: ({ name, title, date }) => `Срок сертификата заканчивается: ${name}, курс «${title}», до ${date}`,
  },
  en: {
    overdue: ({ name, title, date }) => `Training is overdue: ${name}, course "${title}", was due ${date}`,
    missed: ({ name, title, date }) => `Check not done in time: ${name}, "${title}", planned for ${date}`,
    viol: ({ name, title, score }) => `Serious violation in a check: ${name}, "${title}", result ${score ?? 0}%`,
    cert: ({ name, title, date }) => `Certificate is about to expire: ${name}, course "${title}", valid until ${date}`,
  },
  kk: {
    overdue: ({ name, title, date }) => `Оқыту мерзімі өтіп кетті: ${name}, «${title}» курсы, мерзімі ${date}`,
    missed: ({ name, title, date }) => `Тексеру уақытында өткізілмеді: ${name}, «${title}», жоспар бойынша ${date}`,
    viol: ({ name, title, score }) => `Тексерудегі елеулі бұзушылық: ${name}, «${title}», нәтиже ${score ?? 0}%`,
    cert: ({ name, title, date }) => `Сертификаттың мерзімі аяқталуға жақын: ${name}, «${title}» курсы, ${date} дейін`,
  },
  zh: {
    overdue: ({ name, title, date }) => `培训已逾期：${name}，课程“${title}”，截止日期 ${date}`,
    missed: ({ name, title, date }) => `检查未按时完成：${name}，“${title}”，计划于 ${date}`,
    viol: ({ name, title, score }) => `检查中发现严重违规：${name}，“${title}”，结果 ${score ?? 0}%`,
    cert: ({ name, title, date }) => `证书即将到期：${name}，课程“${title}”，有效期至 ${date}`,
  },
};

function escalationText(locale: string | null | undefined, event: EscalationEvent, facts: EscalationFacts): string {
  return texts[resolveMessageLocale(locale)][event](facts);
}

const escalationSubject: Record<MessageLocale, string> = {
  ru: 'Требуется внимание', en: 'Needs attention', kk: 'Назар аудару қажет', zh: '需要关注',
};

/** The letter and the Telegram message of an escalation: the organization's own wording where it wrote one. */
export function escalationLetter(own: CustomTexts, event: EscalationEvent, locale: string | null | undefined, facts: EscalationFacts) {
  const changed = ownNotice(own, `escalation_${event}`, locale, facts);
  const text = changed.body ?? escalationText(locale, event, facts);
  return {
    subject: changed.title ?? escalationSubject[resolveMessageLocale(locale)],
    text,
    telegram: changed.title && changed.body ? `${changed.title}\n${text}` : text,
  };
}
