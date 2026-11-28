import { describe, expect, it } from 'vitest';
import { CROWD_PER_HALL, DEFAULT_MOVIE_MIN, EXIT_BUFFER_MIN, WAVE_WINDOW_MIN, buildCinemaWaves, exitTimeMs, groupWaves, isEveningExit, waveTitle, type CinemaSource, type Showtime } from '../api/_cinemaWaves';
import type { Venue } from '../shared/venues';

const NOW = Date.parse('2026-11-28T10:00:00+08:00');
const at = (hhmm: string, day = '2026-11-28') => `${day}T${hhmm}:00+08:00`;
const show = (title: string, hhmm: string, branch: string | null, durationMin: number | null = 120, day?: string): Showtime => ({ title, startIso: at(hhmm, day), durationMin, hall: null, branch });
const clock = (ms: number) => new Date(ms + 8 * 3_600_000).toISOString().slice(11, 16);

const venue = (name: string, crowd: number, lat: number): Venue => ({ name, shortName: name, category: 'cinema', aliases: [name.toLowerCase()], lat, lng: 106.9, crowd });
const A = venue('Кино А', 400, 47.91);
const B = venue('Кино Б', 150, 47.92);
const SOURCE: CinemaSource = {
  idPrefix: 'demo',
  ticketUrl: 'https://cinema.example/',
  resolve: (branch) => (branch === 'A' ? { venue: A, key: 'a' } : branch === 'B' ? { venue: B, key: 'b' } : null),
};

describe('shared cinema wave engine', () => {
  it('uses start + duration (115 fallback) + 10 minute buffer', () => {
    expect([DEFAULT_MOVIE_MIN, EXIT_BUFFER_MIN, WAVE_WINDOW_MIN, CROWD_PER_HALL]).toEqual([115, 10, 15, 80]);
    expect(clock(exitTimeMs(show('x', '19:00', 'A', 100)))).toBe('20:50');
    expect(clock(exitTimeMs(show('x', '19:00', 'A', null)))).toBe('21:05');
  });

  it('treats 17:30–05:00 exits as evening / night', () => {
    const t = (hhmm: string) => isEveningExit(Date.parse(at(hhmm)));
    expect([t('17:29'), t('17:30'), t('23:59'), t('00:10'), t('04:59'), t('05:00'), t('12:00')]).toEqual([false, true, true, true, true, false, false]);
  });

  it('opens a new wave once an exit is more than 15 minutes after the first of the wave', () => {
    const waves = groupWaves([show('1', '19:00', 'A', 120), show('2', '19:15', 'A', 120), show('3', '19:16', 'A', 120)], 'Кино А');
    expect(waves.map((w) => `${w.venue} ${clock(w.endMs)}×${w.hallCount}`)).toEqual(['Кино А 21:10×2', 'Кино А 21:26×1']);
    expect(waveTitle(waves[0])).toBe('2 танхим зэрэг тарна (1, 2)');
    expect(waveTitle(waves[1])).toBe('3');
  });

  it('groups per branch, caps the crowd at the venue capacity and builds source-prefixed ids', () => {
    const r = buildCinemaWaves(
      [
        show('Орой 1', '19:00', 'A'),
        show('Орой 2', '19:05', 'A'),
        show('Орой 3', '19:00', 'B'), // ижил цагт тарах ч өөр салбар → тусдаа давалгаа
        show('Орой 4', '19:02', 'B'),
        show('Орой 5', '19:04', 'B'), // 3 танхим × 80 = 240 → багтаамж 150-аар хязгаарлагдана
      ],
      NOW,
      SOURCE,
    );
    expect(r.rows.map((x) => [x.external_id, x.venue, x.lat, x.crowd_estimate, x.title, x.ticket_url, x.category])).toEqual([
      ['demo:a:2026-11-28T21:10+08:00', 'Кино А', 47.91, 160, '2 танхим зэрэг тарна (Орой 1, Орой 2)', 'https://cinema.example/', 'Кино'],
      ['demo:b:2026-11-28T21:10+08:00', 'Кино Б', 47.92, 150, '3 танхим зэрэг тарна (Орой 3, Орой 4, Орой 5)', 'https://cinema.example/', 'Кино'],
    ]);
    expect(r.stats).toEqual({ showtimes: 5, inWindow: 5, waves: 2, droppedDaytime: 0, perVenue: { 'Кино А': 1, 'Кино Б': 1 } });
    // ends_at = starts_at + duration нь тарах цагтай таарна.
    expect(r.rows.every((x) => clock(Date.parse(x.starts_at) + x.duration_minutes * 60_000) === '21:10')).toBe(true);
  });

  it('keeps evening waves and daytime waves of 2+ halls; only today and tomorrow, not yet ended', () => {
    const r = buildCinemaWaves(
      [
        show('Өдөр ганц', '12:00', 'A'), // 14:10, 1 танхим → хасна
        show('Өдөр хос 1', '14:00', 'A'),
        show('Өдөр хос 2', '14:10', 'A'), // 16:10–16:20, 2 танхим → үлдэнэ
        show('Орой', '16:00', 'A', 80), // 17:30 → орой
        show('Шөнө', '22:30', 'A', 140), // 01:00 → шөнө
        show('Өнгөрсөн', '07:00', 'A', 90), // 08:40 < now
        show('Маргааш', '20:00', 'A', 120, '2026-11-29'),
        show('Нөгөөдөр', '20:00', 'A', 120, '2026-11-30'),
      ],
      NOW,
      SOURCE,
    );
    expect(r.rows.map((x) => x.title)).toEqual(['2 танхим зэрэг тарна (Өдөр хос 1, Өдөр хос 2)', 'Орой', 'Шөнө', 'Маргааш']);
    expect(r.rows.map((x) => x.external_id.slice(-22, -6))).toEqual(['2026-11-28T16:10', '2026-11-28T17:30', '2026-11-29T01:00', '2026-11-29T22:10']);
    expect(r.stats).toMatchObject({ showtimes: 8, inWindow: 6, waves: 5, droppedDaytime: 1 });
  });

  it('never pins unknown branches — it reports them', () => {
    const r = buildCinemaWaves([show('X', '20:00', 'Шинэ салбар'), show('Y', '20:00', null), show('Z', '20:00', 'A')], NOW, SOURCE);
    expect(r.rows.map((x) => x.title)).toEqual(['Z']);
    expect(r.unmappedBranches).toEqual(['Шинэ салбар', '(салбар тодорхойгүй)']);
  });
});
