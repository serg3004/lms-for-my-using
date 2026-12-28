export type NotificationSummary = {
  id: string;
  type: string;
  data: Record<string, unknown>;
  link: string | null;
  readAt: string | null;
  createdAt: string;
  /** Stage 28.10: the organization's own wording of this kind of notice, per language. */
  custom?: Partial<Record<string, { title?: string; body?: string }>>;
};
