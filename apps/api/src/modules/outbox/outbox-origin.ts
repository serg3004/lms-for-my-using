import { getTelemetryContext } from '../../common/telemetry/telemetry-context.js';

/** Where an event came from, so that its delivery can be traced back to the request that wrote it. */
export function outboxOrigin(): { correlationId?: string } {
  const requestId = getTelemetryContext()?.requestId;
  return requestId ? { correlationId: requestId } : {};
}
