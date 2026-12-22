/** Stage 27.20: "do not pass personal data". Mail addresses, phone numbers and the asker's own name are replaced by labels before anything leaves the server. */
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu;
const PHONE = /(?<![\w])\+?\d[\d\s().-]{8,}\d(?![\w])/gu;

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function redactPersonalData(text: string, names: readonly string[] = []): string {
  let result = text.replace(EMAIL, '[email]').replace(PHONE, '[phone]');
  for (const name of names.map((item) => item.trim()).filter((item) => item.length >= 2).sort((a, b) => b.length - a.length)) {
    result = result.replace(new RegExp(escape(name), 'giu'), '[name]');
  }
  return result;
}
