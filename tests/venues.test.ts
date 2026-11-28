import { describe, expect, it } from 'vitest';
import { VENUES, inUbBounds, matchVenue, normalizeVenueText, overseasInVenue, provinceInTitle, provinceInVenue } from '../api/_venues';

describe('matchVenue', () => {
  it('is case-insensitive and prefers the longest alias', () => {
    expect(matchVenue('МОНГОЛ БӨХИЙН ӨРГӨӨ')?.name).toBe('Монгол бөхийн өргөө');
    expect(matchVenue('Улсын драмын эрдмийн театр, их танхим')?.name).toBe('Улсын драмын эрдмийн театр');
    expect(matchVenue('AIC Steppe Arena')?.crowd).toBe(2600);
    expect(matchVenue('«Шангри-Ла» зочид буудал')?.name).toBe('Шангри-Ла');
    expect(matchVenue('МУБИС 9 БАЙР')?.name).toBe('МУБИС');
    expect(matchVenue('Хаа нэгтээ')).toBeNull();
    expect(matchVenue(null)).toBeNull();
  });

  it('normalises Latin look-alike letters to Cyrillic', () => {
    expect(normalizeVenueText('Mонголын Уран зургийн галерей')).toBe(normalizeVenueText('Монголын Уран зургийн галерей'));
    expect(matchVenue('Mонголын Уран зургийн галерей')?.name).toBe('Монголын Уран зургийн галерей');
    expect(matchVenue('COЁЛЫН ТӨВ ӨРГӨӨ')?.name).toBe('Соёлын төв өргөө'); // Латин C, O
    expect(matchVenue('Tусгаар тогтнолын ордон')?.name).toBe('Тусгаар тогтнолын ордон'); // Латин T
    // Латин нэртэй газрууд хэвээр таарна.
    expect(matchVenue('UB PALACE')?.name).toBe('UB Palace');
    expect(matchVenue('ug arena')?.name).toBe('UG Arena');
  });

  it('knows the newly added venues', () => {
    const cases: [string, string, number][] = [
      ['Уран зургийн галерей', 'Монголын Уран зургийн галерей', 250],
      ['УБТЗ-ын соёлын ордон', 'Ган зам палас', 700],
      ['Ган зам палас', 'Ган зам палас', 700],
      ['Тусгаар тогтнолын ордон', 'Тусгаар тогтнолын ордон', 600],
      ['Цэргийн дуу бүжгийн эрдмийн чуулга', 'Цэргийн дуу бүжгийн эрдмийн чуулга', 500],
      ['Үндэсний Урлагийн Их Театр', 'Үндэсний Урлагийн Их Театр', 500],
      ['ҮУИТ', 'Үндэсний Урлагийн Их Театр', 500],
      ['The Grand Hill', 'The Grand Hill', 400],
      ['Гранд Хилл', 'The Grand Hill', 400],
      ['РЦНК', 'РЦНК (Русский дом)', 450],
      ['Русский дом', 'РЦНК (Русский дом)', 450],
      ['Оросын шинжлэх ухаан соёлын төв', 'РЦНК (Русский дом)', 450],
    ];
    for (const [input, name, crowd] of cases) {
      expect(matchVenue(input), input).toMatchObject({ name, crowd });
    }
    expect(VENUES.every((v) => inUbBounds(v.lat, v.lng))).toBe(true);
  });
});

describe('outside-Ulaanbaatar detection', () => {
  it('finds provinces in venue names', () => {
    for (const v of ['Дархан-Уул аймгийн Залуучууд театр', 'Darkhan Youth Theatre', 'Эрдэнэт хотын Соёлын ордон', 'Орхон аймаг', 'Чойбалсан', 'Ховд их сургууль', 'Даланзадгад', 'Баян-Өлгий', 'Говь-Алтай аймаг', 'Увс аймгийн ХДТ', 'Сайншандын театр']) {
      expect(provinceInVenue(v), v).not.toBeNull();
    }
  });

  it('does not flag Ulaanbaatar places', () => {
    for (const v of ['Сүхбаатар дүүргийн соёлын ордон', 'Сүхбаатарын талбай', 'Улсын драмын эрдмийн театр', 'UB Palace', 'Баянзүрх дүүрэг', 'Хувьсгалчдын гудамж', null, undefined]) {
      expect(provinceInVenue(v), String(v)).toBeNull();
    }
    expect(provinceInVenue(null, 'Хан-Уул', 'Дархан театр')).toBe(normalizeVenueText('дархан'));
  });

  it('uses only unambiguous forms in titles', () => {
    expect(provinceInTitle('Дархан хотод болох тоглолт')).not.toBeNull();
    expect(provinceInTitle('Аялан тоглолт: Эрдэнэт хот')).not.toBeNull();
    expect(provinceInTitle('LIVE in Darkhan')).not.toBeNull();
    for (const t of ['Дархан аварга Б.Бат-Эрдэнийн нэрэмжит барилдаан', 'Булганы бие даасан тоглолт', 'Хатан Туул мөрөн', 'Сэлэнгэ дуучны тоглолт', 'Дорнод Монголын дуу']) {
      expect(provinceInTitle(t), t).toBeNull();
    }
  });

  it('checks the Ulaanbaatar bounding box', () => {
    expect(inUbBounds(47.9188, 106.9176)).toBe(true);
    expect(inUbBounds(47.8475, 106.7931)).toBe(true); // Steppe Arena
    expect(inUbBounds(49.027, 104.044)).toBe(false); // Эрдэнэт
    expect(inUbBounds(49.4867, 105.9228)).toBe(false); // Дархан
  });
});

describe('venues added from the live "Байршил шалгах" list', () => {
  it('matches ASA Arena, Tengis, Ulaanbaatar Theatre and ITC / Ballroom ZU', () => {
    const cases: [string, string, number, number, number][] = [
      ['ASA Arena', 'Улсын цирк', 47.9125, 106.9114, 1500],
      ['АСА АРЕНА', 'Улсын цирк', 47.9125, 106.9114, 1500],
      ['Тэнгис кино театр', 'Тэнгис кино театр', 47.9228, 106.9048, 400],
      ['Tengis Cinema, 3-р танхим', 'Тэнгис кино театр', 47.9228, 106.9048, 400],
      ['Улаанбаатар театр', 'Улаанбаатар театр', 47.9225, 106.9242, 500],
      ['"Улаанбаатар" чуулга', 'Улаанбаатар театр', 47.9225, 106.9242, 500],
      ['ITC таур', 'ITC таур / Ballroom ZU', 47.914, 106.922, 400],
      ['Ballroom ZU', 'ITC таур / Ballroom ZU', 47.914, 106.922, 400],
      ['ZU танхим, ITC Tower', 'ITC таур / Ballroom ZU', 47.914, 106.922, 400],
    ];
    for (const [input, name, lat, lng, crowd] of cases) {
      expect(matchVenue(input), input).toMatchObject({ name, lat, lng, crowd });
    }
  });
});

describe('overseas detection (venue fields only)', () => {
  it('flags foreign countries and cities in venue names', () => {
    for (const v of ['SINGAPORE', 'Tokyo-Japan', 'HONGKONG-MACAO', 'HONGKONG', 'Hong Kong', 'Сөүл хот', 'Seoul, Korea', 'Бээжин', 'London O2', 'Сидней, Австрали', 'USA', 'Chicago, USA', 'Европ аялал']) {
      expect(overseasInVenue(v), v).not.toBeNull();
    }
  });

  it('does not flag Ulaanbaatar streets and businesses named after foreign cities', () => {
    for (const v of ['Сөүлийн гудамж, Гранд паб', 'Seoul Street', 'Tokyo ресторан', 'Берлин бургер', 'Москва ресторан', 'Paris Club', 'Улсын драмын эрдмийн театр', 'UB Palace', 'Busan', null]) {
      expect(overseasInVenue(v), String(v)).toBeNull();
    }
    expect(overseasInVenue('Usage hall')).toBeNull();
    // «Republic» доторх pub, «Ulaanbaatar» доторх bar нь бизнесийн үг биш.
    expect(overseasInVenue('Seoul, Republic of Korea')).not.toBeNull();
    expect(overseasInVenue('Tokyo Dome City Hall')).not.toBeNull();
  });
});
