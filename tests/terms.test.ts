import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CONTACT_PLACEHOLDER,
  LOCATION_TEXT,
  TERMS_DATE,
  TERMS_SECTIONS,
  TERMS_VERSION,
  USAGE_TEXT,
  needsTermsAcceptance,
  parseAcceptedTerms,
} from '../shared/terms';

describe('terms version check', () => {
  it('stores and reads a version number only', () => {
    expect(parseAcceptedTerms('1.0')).toBe('1.0');
    expect(parseAcceptedTerms(' 2.3 ')).toBe('2.3');
    expect(parseAcceptedTerms(null)).toBeNull();
    expect(parseAcceptedTerms('')).toBeNull();
    expect(parseAcceptedTerms('yes')).toBeNull();
  });

  it('needs acceptance on first open and whenever the version changes', () => {
    expect(needsTermsAcceptance(null)).toBe(true);
    expect(needsTermsAcceptance(TERMS_VERSION)).toBe(false);
    expect(needsTermsAcceptance('0.9', '1.0')).toBe(true);
    expect(needsTermsAcceptance('1.0', '1.1')).toBe(true);
  });

  it('has a version and an ISO date', () => {
    expect(TERMS_VERSION).toMatch(/^\d+\.\d+$/);
    expect(TERMS_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('terms content', () => {
  const all = TERMS_SECTIONS.flatMap((s) => [s.title, ...s.paragraphs]).join('\n');

  it('has the six required sections in order', () => {
    expect(TERMS_SECTIONS.map((s) => s.title)).toEqual([
      '1. TaxiUrtuu гэж юу вэ',
      '2. Өгөгдөл ба нууцлал',
      '3. Тооцоолол, баталгаа биш',
      '4. Аюулгүй байдал',
      '5. Жолоочийн мэдээлэл',
      '6. Нөхцөлийн өөрчлөлт ба холбоо барих',
    ]);
  });

  it('carries the former welcome-screen texts word for word, with "Нэр, утасны дугаар шаардахгүй" once', () => {
    expect(TERMS_SECTIONS[1].paragraphs).toEqual([LOCATION_TEXT, USAGE_TEXT]);
    expect(all.match(/Нэр, утасны дугаар шаардахгүй/g)).toHaveLength(1);
  });

  it('keeps the contact placeholder for the owner to fill in', () => {
    expect(all).toContain(CONTACT_PLACEHOLDER);
    expect(CONTACT_PLACEHOLDER).toBe('<холбоо барих>');
  });

  it('the welcome texts match what the previous release showed', () => {
    const previous = readFileSync(new URL('./fixtures/welcome-texts-2026-11-28.json', import.meta.url), 'utf8');
    expect(JSON.parse(previous)).toEqual({ LOCATION_TEXT, USAGE_TEXT });
  });
});

describe('/terms is served by the SPA', () => {
  it('vercel.json rewrites /terms to index.html', () => {
    const v = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as { rewrites: { source: string; destination: string }[] };
    expect(v.rewrites).toContainEqual({ source: '/terms', destination: '/index.html' });
  });
});
