import type { Prisma } from '@prisma/client';

export type OutboxEventInput = {
  topic: string;
  payload: Prisma.InputJsonObject;
};

export type OutboxMetrics = {
  unpublishedCount: number;
  /** Events set aside after the last attempt; they wait for a person. */
  deadCount: number;
  oldestUnpublishedAt: Date | null;
  lagMilliseconds: number;
};
