import { describe, expect, it } from 'vitest';
import {
  LoginThrottle,
  SESSION_TTL_MS,
  createSessionToken,
  passwordMatches,
  readCookie,
  verifySessionToken,
} from './auth.ts';

describe('admin sessions', () => {
  it('accepts its own token until it expires', () => {
    const token = createSessionToken('secret', 1_000);
    expect(verifySessionToken('secret', token, 2_000)).toBe(true);
    expect(verifySessionToken('secret', token, 1_000 + SESSION_TTL_MS)).toBe(false);
  });

  it('rejects tokens signed with another password or tampered with', () => {
    const token = createSessionToken('secret', 1_000);
    expect(verifySessionToken('other', token, 2_000)).toBe(false);
    const [expires, signature] = token.split('.');
    expect(verifySessionToken('secret', `${Number(expires) + 1}.${signature}`, 2_000)).toBe(false);
    expect(verifySessionToken('secret', 'garbage', 2_000)).toBe(false);
    expect(verifySessionToken('secret', undefined, 2_000)).toBe(false);
    expect(verifySessionToken('', token, 2_000)).toBe(false);
  });

  it('compares passwords and never accepts an empty configured one', () => {
    expect(passwordMatches('secret', 'secret')).toBe(true);
    expect(passwordMatches('secret', 'Secret')).toBe(false);
    expect(passwordMatches('', '')).toBe(false);
  });

  it('reads a cookie from the header', () => {
    expect(readCookie('a=1; fp_admin=x%2Ey; b=2', 'fp_admin')).toBe('x.y');
    expect(readCookie('a=1', 'fp_admin')).toBeUndefined();
    expect(readCookie(undefined, 'fp_admin')).toBeUndefined();
  });
});

describe('LoginThrottle', () => {
  it('blocks a client after too many failures within the window', () => {
    const throttle = new LoginThrottle(2, 1_000);
    throttle.fail('ip', 0);
    expect(throttle.allowed('ip', 10)).toBe(true);
    throttle.fail('ip', 20);
    expect(throttle.allowed('ip', 30)).toBe(false);
    expect(throttle.allowed('other', 30)).toBe(true);
    expect(throttle.allowed('ip', 1_025)).toBe(true);
    throttle.fail('ip', 1_030);
    throttle.reset('ip');
    expect(throttle.allowed('ip', 1_040)).toBe(true);
  });
});
