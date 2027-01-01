/**
 * Plan 28.17: the server may answer «confirm that it is you» to a protected action. One window asks, and the same
 * request is sent again; several requests waiting at once share the one window.
 */
type Ask = () => Promise<boolean>;

let ask: Ask | null = null;
let waiting: Promise<boolean> | null = null;

export function setConfirmationWindow(next: Ask | null) {
  ask = next;
}

export function askConfirmation(): Promise<boolean> {
  if (!ask) return Promise.resolve(false);
  waiting ??= ask().finally(() => { waiting = null; });
  return waiting;
}

export async function withConfirmation(send: () => Promise<Response>): Promise<Response> {
  const response = await send();
  if (response.status !== 403) return response;
  const body = await response.clone().json().catch(() => null) as { error?: { details?: { code?: string }[] } } | null;
  if (!body?.error?.details?.some((detail) => detail.code === 'CONFIRMATION_REQUIRED')) return response;
  return (await askConfirmation()) ? send() : response;
}
