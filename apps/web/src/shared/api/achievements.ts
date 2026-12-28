import { apiRequest } from '../apiClient.js';

export type Achievements = { xp: number; level: number; toNext: number; levelShare: number; streak: number; badges: { id: string; earned: boolean }[] };

export const getAchievements = (signal?: AbortSignal) => apiRequest<Achievements>('/learner-dashboard/achievements', { signal });
