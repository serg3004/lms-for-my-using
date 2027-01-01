import { apiRequest } from '../apiClient.js';

import type { operations } from './generated/contract.js';

// The shapes come from the server's contract (plan 28.19), so a field renamed there fails the type check here.
type Operation<Name extends keyof operations> = operations[Name];
type Body<Name extends 'PositionsController_createPosition' | 'PositionsController_updatePosition'> = NonNullable<Operation<Name>['requestBody']>['content']['application/json'];

export type Position = Operation<'PositionsController_getPosition'>['responses'][200]['content']['application/json'];
export type PositionPage = Operation<'PositionsController_listPositions'>['responses'][200]['content']['application/json'];
export type PositionQuery = NonNullable<Operation<'PositionsController_listPositions'>['parameters']['query']>;
export type CreatePositionPayload = Body<'PositionsController_createPosition'>;
export type UpdatePositionPayload = Body<'PositionsController_updatePosition'>;

function listQuery(params: PositionQuery) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]),
  ).toString();
  return qs ? `?${qs}` : '';
}

export function listPositions(params: PositionQuery = {}) {
  return apiRequest<PositionPage>(`/positions${listQuery(params)}`);
}

export function getPosition(id: string) {
  return apiRequest<Position>(`/positions/${encodeURIComponent(id)}`);
}

export function createPosition(payload: CreatePositionPayload) {
  return apiRequest<Position>('/positions', { method: 'POST', body: JSON.stringify(payload) });
}

export function updatePosition(id: string, payload: UpdatePositionPayload) {
  return apiRequest<Position>(`/positions/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
}

export function archivePosition(id: string) {
  return apiRequest<Position>(`/positions/${encodeURIComponent(id)}/archive`, { method: 'POST' });
}

export function restorePosition(id: string) {
  return apiRequest<Position>(`/positions/${encodeURIComponent(id)}/restore`, { method: 'POST' });
}
