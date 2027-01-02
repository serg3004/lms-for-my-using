import { Prisma } from '@prisma/client';

/** PR 457: the stored columns for a scale's default explanation rule ("off" clears the answers and "required"). */
export function noteData(input: { noteRule?: string; noteAnswers?: string[]; noteRequired?: boolean }) {
  if (input.noteRule !== 'on_answers') return { noteRule: 'off', noteAnswers: Prisma.DbNull, noteRequired: false };
  return { noteRule: 'on_answers', noteAnswers: input.noteAnswers ?? [], noteRequired: input.noteRequired === true };
}

export function keepKnownAnswers(stored: unknown, values: number[]): string[] {
  const known = new Set(values.map(String));
  return Array.isArray(stored) ? stored.filter((answer): answer is string => typeof answer === 'string' && known.has(answer)) : [];
}

export const scaleSelect = {
  id: true,
  organizationId: true,
  name: true,
  status: true,
  isDefault: true,
  noteRule: true,
  noteAnswers: true,
  noteRequired: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
  levels: {
    orderBy: { value: 'asc' as const },
    select: { id: true, value: true, label: true, score: true, color: true },
  },
} as const;
