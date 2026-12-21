import { ipAllowed, isValidIpRule, normalizeIp } from './ip-allowlist.js';

describe('ip allowlist (stage 27.19)', () => {
  it('lets everybody in when the list is empty', () => {
    expect(ipAllowed('198.51.100.9', [])).toBe(true);
    expect(ipAllowed(undefined, [])).toBe(true);
  });

  it('matches single addresses and IPv4 networks', () => {
    const rules = ['203.0.113.7', '10.0.0.0/24', '2001:db8::1'];
    expect(ipAllowed('203.0.113.7', rules)).toBe(true);
    expect(ipAllowed('10.0.0.200', rules)).toBe(true);
    expect(ipAllowed('10.0.1.1', rules)).toBe(false);
    expect(ipAllowed('2001:db8::1', rules)).toBe(true);
    expect(ipAllowed('2001:db8::2', rules)).toBe(false);
  });

  it('treats an IPv4-mapped IPv6 address as the IPv4 one', () => {
    expect(normalizeIp('::ffff:10.0.0.5')).toBe('10.0.0.5');
    expect(ipAllowed('::ffff:10.0.0.5', ['10.0.0.0/24'])).toBe(true);
  });

  it('never lets an unknown address into a non-empty list and ignores broken rules', () => {
    expect(ipAllowed(undefined, ['10.0.0.0/8'])).toBe(false);
    expect(ipAllowed('10.1.2.3', ['nonsense', '10.0.0.0/8'])).toBe(true);
    expect(ipAllowed('1.2.3.4', ['0.0.0.0/0'])).toBe(true);
  });

  it('validates the text of a rule', () => {
    expect(isValidIpRule('10.0.0.0/24')).toBe(true);
    expect(isValidIpRule('10.0.0.0/33')).toBe(false);
    expect(isValidIpRule('2001:db8::/32')).toBe(false);
    expect(isValidIpRule('999.1.1.1')).toBe(false);
    expect(isValidIpRule('')).toBe(false);
  });
});
