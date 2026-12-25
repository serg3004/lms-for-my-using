import { formatDate } from '../../shared/formatDate.js';
import type { CourseStatus } from './types.js';

/** The create window has a plain text box; the course keeps its description as the paragraphs the editor of the course writes. */
export function plainToHtml(value: string) {
  const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return value.trim().split(/\n{2,}/).filter(Boolean).map((part) => `<p>${escape(part.trim()).replace(/\n/g, '<br>')}</p>`).join('');
}

export function slugifyTitle(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function statusToBadgeVariant(status: CourseStatus) {
  if (status === 'published') return 'published' as const;
  if (status === 'archived') return 'neutral' as const;
  return 'draft' as const;
}

export function formatRelativeDate(value: string): string {
  const diff = Date.now() - new Date(value).getTime();
  const days = Math.floor(diff / 86_400_000);
  if (days === 0) return 'Сегодня';
  if (days === 1) return '1 день назад';
  if (days < 7) return `${days} дн. назад`;
  if (days < 14) return '1 нед. назад';
  if (days < 30) return `${Math.floor(days / 7)} нед. назад`;
  return formatDate(value);
}
