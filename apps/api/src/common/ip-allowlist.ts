import { isIP } from 'node:net';

/**
 * Stage 27.19: the addresses an organization lets people sign in from. A rule is one address (`203.0.113.7`, `2001:db8::1`)
 * or an IPv4 network (`10.0.0.0/24`). An empty list means any address.
 */
export const maxAllowedIpRules = 50;

/** `::ffff:10.0.0.1` is the same machine as `10.0.0.1`. */
export function normalizeIp(address: string | undefined | null): string {
  return (address ?? '').trim().replace(/^::ffff:/i, '').toLowerCase();
}

function ipv4ToNumber(address: string): number {
  return address.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);
}

type Rule = { network: number; mask: number } | { exact: string };

/** Null when the text is not an address or an IPv4 network. */
export function parseIpRule(text: string): Rule | null {
  const value = normalizeIp(text);
  const [address, bits, ...rest] = value.split('/');
  if (!address || rest.length > 0) return null;
  const family = isIP(address);
  if (family === 0) return null;
  if (bits === undefined) return { exact: address };
  if (family !== 4 || !/^\d{1,2}$/.test(bits) || Number(bits) > 32) return null;
  const length = Number(bits);
  const mask = length === 0 ? 0 : (0xffffffff << (32 - length)) >>> 0;
  return { network: (ipv4ToNumber(address) & mask) >>> 0, mask };
}

export const isValidIpRule = (text: string) => parseIpRule(text) !== null;

/** True when the list is empty or the address matches one of its rules. An unknown address never matches a non-empty list. */
export function ipAllowed(address: string | undefined | null, rules: readonly string[]): boolean {
  if (rules.length === 0) return true;
  const ip = normalizeIp(address);
  if (!ip) return false;
  const family = isIP(ip);
  return rules.some((text) => {
    const rule = parseIpRule(text);
    if (!rule) return false;
    if ('exact' in rule) return rule.exact === ip;
    return family === 4 && ((ipv4ToNumber(ip) & rule.mask) >>> 0) === rule.network;
  });
}
