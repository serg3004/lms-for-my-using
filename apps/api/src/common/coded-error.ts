/**
 * An error body the API filter keeps as it is: a stable HTTP-level `code`, and the machine-readable reason in `details[].code`,
 * so a screen can say exactly what happened (for example `AUTH_IP_NOT_ALLOWED`) without parsing the message.
 */
export function codedError(code: 'BAD_REQUEST' | 'FORBIDDEN' | 'CONFLICT' | 'NOT_FOUND', reason: string, message: string) {
  return { error: { code, message, details: [{ code: reason, message }] } };
}
