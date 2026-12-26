import type { TFunction } from 'i18next';

import { formatDate } from '../../shared/formatDate.js';
import type { ReviewRow } from './model.js';

const KIND_DEFAULT: Record<ReviewRow['kind'], string> = {
  photo: 'Photo', practical: 'Practical task', workplace_check: 'Workplace check', answer: 'Test answer', checklist: 'Checklist',
};

/** «Курс · Фото», «Тест · Ответ на тест · вопрос»: what the work is and where it comes from. */
export function reviewAbout(row: ReviewRow, t: TFunction): string {
  return [row.title, t(`admin.reviews.kind.${row.kind}`, KIND_DEFAULT[row.kind]), row.subtitle].filter(Boolean).join(' · ');
}

/** «10.12.2026 04:50»: when the work was sent. */
export function reviewDate(value: string, locale: string): string {
  return formatDate(value, locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(', ', ' ');
}
