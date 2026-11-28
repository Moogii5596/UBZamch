import { describe, expect, it } from 'vitest';
import { INSTALL_STEPS, LOCATION_TEXT, WELCOME_LINES, detectPlatform, installOrder, shouldShowWelcome } from '../shared/welcome';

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
  it('shows once, never on /admin or to automated browsers', () => {
    expect(shouldShowWelcome({ seen: false, pathname: '/', automated: false })).toBe(true);
    expect(shouldShowWelcome({ seen: true, pathname: '/', automated: false })).toBe(false);
    expect(shouldShowWelcome({ seen: false, pathname: '/admin', automated: false })).toBe(false);
    expect(shouldShowWelcome({ seen: false, pathname: '/', automated: true })).toBe(false);
  });
});

describe('copy', () => {
  it('has exactly three lines about what the app does, both install guides and the location note', () => {
    expect(WELCOME_LINES).toHaveLength(3);
    expect(INSTALL_STEPS.android.steps).toContain('Нүүр дэлгэцэнд нэмэх');
    expect(INSTALL_STEPS.ios.steps).toContain('Нүүр дэлгэцэнд нэмэх');
    expect(LOCATION_TEXT).toContain('Хүн байна уу?');
  });
});
