import { apiRequest } from '../apiClient.js';

export const TEXT_LANGS = ['ru', 'en', 'kk', 'zh'] as const;
export type TextLang = (typeof TEXT_LANGS)[number];
export type OwnText = { title?: string; body?: string };

export type NotificationText = {
  key: string;
  kind: 'letter' | 'notice';
  placeholders: string[];
  required: string[];
  standard: Record<TextLang, OwnText>;
  custom: Partial<Record<TextLang, OwnText>>;
};

export const listNotificationTexts = () => apiRequest<{ items: NotificationText[] }>('/notification-texts');
export const saveNotificationText = (input: { key: string; lang: TextLang; title: string; body: string }) =>
  apiRequest<{ key: string; custom: NotificationText['custom'] }>('/notification-texts', { method: 'PUT', body: JSON.stringify(input) });
