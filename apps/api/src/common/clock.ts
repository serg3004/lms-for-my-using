/**
 * The current time. The parity run (plan 28) pins it with `LMS_FIXED_NOW`, so the demo data, which is dated around the clock the
 * reference was shot with, gives the same numbers on every run. `config/env.ts` refuses the variable unless `NODE_ENV=test`.
 */
export function currentTime(): Date {
  const fixed = process.env['LMS_FIXED_NOW'];
  return fixed ? new Date(fixed) : new Date();
}
