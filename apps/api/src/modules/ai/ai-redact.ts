/** Stage 27.20: "do not pass personal data". Mail addresses, phone numbers and the asker's own name are replaced by labels before anything leaves the server. */
/** Bounded lengths (an address is at most 64 + 255 characters), so a long string of dots or plus signs cannot make the search slow. */
const EMAIL = /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}/gu;
/** One pass over a run of digits, spaces and phone punctuation; no nested repetition, so long input cannot make it slow. */
const PHONE_RUN = /(?<![\w])\+?\d[\d\s().-]*/gu;

function redactPhones(text: string): string {
  return text.replace(PHONE_RUN, (run, offset: number) => {
    let end = run.length;
    while (end > 0 && /[\s().-]/u.test(run.charAt(end - 1))) end -= 1;
    const body = run.slice(0, end);
    const tail = run.slice(end);
    const next = text.charAt(offset + run.length);
    const long = body.length >= 10 && !/\w/u.test(tail === '' ? next : '');
    return long ? `[phone]${tail}` : run;
  });
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function redactPersonalData(text: string, names: readonly string[] = []): string {
  let result = redactPhones(text.replace(EMAIL, '[email]'));
  for (const name of names.map((item) => item.trim()).filter((item) => item.length >= 2).sort((a, b) => b.length - a.length)) {
    result = result.replace(new RegExp(escape(name), 'giu'), '[name]');
  }
  return result;
}
