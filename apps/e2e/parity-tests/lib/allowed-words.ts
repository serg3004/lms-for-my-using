import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { words } from './match.js';

// Words that legitimately stay as they are in every language: names and titles of the demo data (they are data, not interface), names of the languages,
// and the authorship line that the owner asked to keep on every page.
const demoFile = fileURLToPath(new URL('../../../api/prisma/mockup-demo-data.json', import.meta.url));
const strings: string[] = [];
const walk = (value: unknown) => {
  if (typeof value === 'string') strings.push(value);
  else if (Array.isArray(value)) value.forEach(walk);
  else if (value && typeof value === 'object') Object.values(value).forEach(walk);
};
walk(JSON.parse(readFileSync(demoFile, 'utf8')));
// The texts of the demo practical works (stage 28.5): what learners wrote, so data too.
walk(['Выполнил по инструкции, фото приложено.', 'Провёл инвентаризацию стеллажа B, расхождений нет.', 'Провёл инструктаж смены, лист подписан.']);
// The places and QR codes of «Карта проверок» (stage 28.6), written by the demo seed.
walk(['Магазин Абай Мега Сарыарка Хан Шатыр Шымкент Плаза Караганда', 'Склад Алматы-Север Астана Колл-центр Офис Атырау', 'Касса зона приёмки рабочее место Павлодар']);
// The auto-assignment rules of the demo organization (stage 28.8).
walk(['Адаптация для всех новых сотрудников', 'Кассирам: курс по кассе при переводе']);
// The name of the AI assistant of the demo organization (stage 28.10), written by the demo seed.
walk(['Лумо']);
// The longread and the items of «Открытие смены» the studio screens open (stage 28.11), written by the demo seed.
walk(['Добро пожаловать в команду', 'Рабочее место чистое и свободное', 'Средства защиты на месте', 'Инструкции доступны сотруднику', 'Оборудование исправно', 'Сотрудник знает порядок действий при ЧС', 'Журнал заполнен']);
walk(['Русский', 'English', 'Қазақша', '中文', 'Идея и разработка: Сергей Афанасов', 'LearnSpace']);

export const allowedWords = new Set(words(strings.join(' ')));
/** Titles of the demo data made of everyday words: allowed only as the whole phrase, never word by word. */
export const dataPhrases = ['Практическое задание'];

export const hasCyrillic = (word: string) => /[а-яёәғқңөұүһі]/i.test(word);
