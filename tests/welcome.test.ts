import { describe, expect, it } from 'vitest';
import { INSTALL_STEPS, WELCOME_LINES, detectPlatform, installOrder, shouldShowWelcome } from '../shared/welcome';
import { LOCATION_TEXT } from '../shared/terms';

describe('detectPlatform', () => {
  it('recognises iPhone, iPadOS-as-Mac and Android', () => {
    expect(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)', 'iPhone', 5)).toBe('ios');
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe('ios');
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14; SM-A546E)', 'Linux armv8l', 5)).toBe('android');
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe('other');
  });
  it('lists the driver’s own platform first', () => {
    expect(installOrder('ios')).toEqual(['ios', 'android']);
    expect(installOrder('android')).toEqual(['android', 'ios']);
    expect(installOrder('other')).toEqual(['android', 'ios']);
  });
});

describe('shouldShowWelcome', () => {
  const at = (o: Partial<Parameters<typeof shouldShowWelcome>[0]>) =>
    shouldShowWelcome({ acceptedTermsVersion: null, currentTermsVersion: '1.0', pathname: '/', automated: false, ...o });
  it('shows until the current terms version is accepted', () => {
    expect(at({})).toBe(true);
    expect(at({ acceptedTermsVersion: '1.0' })).toBe(false);
  });
  it('shows again when the terms version changes', () => {
    expect(at({ acceptedTermsVersion: '1.0', currentTermsVersion: '1.1' })).toBe(true);
  });
  it('never on /admin, /terms or to automated browsers', () => {
    expect(at({ pathname: '/admin' })).toBe(false);
    expect(at({ pathname: '/terms' })).toBe(false);
    expect(at({ automated: true })).toBe(false);
  });
});

describe('copy', () => {
  it('has exactly three lines about what the app does, both install guides (location note now lives in the terms)', () => {
    expect(WELCOME_LINES).toHaveLength(3);
    expect(INSTALL_STEPS.android.steps).toContain('Нүүр дэлгэцэнд нэмэх');
    expect(INSTALL_STEPS.ios.steps).toContain('Нүүр дэлгэцэнд нэмэх');
    expect(LOCATION_TEXT).toContain('Хүн байна уу?');
  });
});
