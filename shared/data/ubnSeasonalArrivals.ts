/**
 * Чингис хаан ОУНБ-ын улирлын ирэх нислэг (2026-10-25 – 2027-03-27) — migration 0020-ын офлайн хуулбар.
 * scripts/import-ubn-timetable.ts үүсгэсэн; гараар засахгүй.
 */
import type { SeasonalScheduleRow } from '../ubnTimetable.js';

export const UBN_SEASON = { from: "2026-10-25", to: "2027-03-27" } as const;

export const UBN_SEASONAL_ARRIVALS: SeasonalScheduleRow[] = [
  {
    "flightNo": "IAE230",
    "origin": "Эрхүү",
    "airline": "IrAero",
    "startTime": "00:20",
    "daysOfWeek": [
      2
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-23",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "DKH1527",
    "origin": "Санья/Хайнань",
    "airline": "Juneyao Air",
    "startTime": "01:00",
    "daysOfWeek": [
      3
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "IAE230",
    "origin": "Эрхүү",
    "airline": "IrAero",
    "startTime": "01:00",
    "daysOfWeek": [
      4,
      6
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL2972",
    "origin": "ХонгКонг",
    "airline": "МИАТ",
    "startTime": "01:10",
    "daysOfWeek": [
      2,
      4,
      7
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-26",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL706",
    "origin": "Пукет",
    "airline": "МИАТ",
    "startTime": "01:15",
    "daysOfWeek": [
      1,
      3,
      5
    ],
    "validFrom": "2026-12-01",
    "validTo": "2027-03-07",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "SBI6341",
    "origin": "Эрхүү",
    "airline": "S7 Airlines",
    "startTime": "01:20",
    "daysOfWeek": [
      2,
      5
    ],
    "validFrom": "2026-12-14",
    "validTo": "2027-03-26",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML816",
    "origin": "Санья/Хайнань",
    "airline": "Хүннү Эйр",
    "startTime": "02:05",
    "daysOfWeek": [
      5
    ],
    "validFrom": "2026-11-04",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL504",
    "origin": "Токио/Нарита",
    "airline": "МИАТ",
    "startTime": "02:35",
    "daysOfWeek": [
      7
    ],
    "validFrom": "2026-10-31",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 230
  },
  {
    "flightNo": "MGL308",
    "origin": "Сөүл/Инчеон",
    "airline": "МИАТ",
    "startTime": "02:40",
    "daysOfWeek": [
      1,
      3,
      6,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL1724",
    "origin": "Сингапур/Чанги",
    "airline": "МИАТ",
    "startTime": "02:55",
    "daysOfWeek": [
      3,
      7
    ],
    "validFrom": "2026-12-15",
    "validTo": "2027-02-13",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL258",
    "origin": "Хөх хот",
    "airline": "МИАТ",
    "startTime": "03:15",
    "daysOfWeek": [
      1,
      4,
      6
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "VSV813",
    "origin": "Астана",
    "airline": "SCAT",
    "startTime": "03:45",
    "daysOfWeek": [
      6
    ],
    "validFrom": "2026-10-31",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL138",
    "origin": "Франкфурт",
    "airline": "МИАТ",
    "startTime": "04:45",
    "daysOfWeek": [
      2,
      4,
      6
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-26",
    "domestic": false,
    "crowd": 230
  },
  {
    "flightNo": "MGL138",
    "origin": "Франкфурт",
    "airline": "МИАТ",
    "startTime": "04:45",
    "daysOfWeek": [
      1
    ],
    "validFrom": "2026-12-20",
    "validTo": "2027-02-14",
    "domestic": false,
    "crowd": 230
  },
  {
    "flightNo": "VSV813",
    "origin": "Астана",
    "airline": "SCAT",
    "startTime": "05:05",
    "daysOfWeek": [
      3
    ],
    "validFrom": "2026-10-28",
    "validTo": "2027-03-24",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL272",
    "origin": "Бээжин/Капитал",
    "airline": "МИАТ",
    "startTime": "05:20",
    "daysOfWeek": [
      2,
      4,
      6
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL162",
    "origin": "Истанбул",
    "airline": "МИАТ",
    "startTime": "05:30",
    "daysOfWeek": [
      1,
      5
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-25",
    "domestic": false,
    "crowd": 230
  },
  {
    "flightNo": "MML802",
    "origin": "Бээжин/Дашин",
    "airline": "Хүннү Эйр",
    "startTime": "05:35",
    "daysOfWeek": [
      1,
      2,
      4,
      6
    ],
    "validFrom": "2026-10-25",
    "validTo": "2026-11-30",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "THY236",
    "origin": "Истанбул",
    "airline": "Turkish Airlines",
    "startTime": "07:25",
    "daysOfWeek": [
      2,
      4,
      6
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "VJC5056",
    "origin": "Хо Ши Мин",
    "airline": "VietJet Air",
    "startTime": "07:30",
    "daysOfWeek": [
      7
    ],
    "validFrom": "2026-12-20",
    "validTo": "2027-01-17",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML812",
    "origin": "Хайкоу/Хайнань",
    "airline": "Хүннү Эйр",
    "startTime": "09:10",
    "daysOfWeek": [
      3
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML818",
    "origin": "Санья/Хайнань",
    "airline": "Хүннү Эйр",
    "startTime": "09:10",
    "daysOfWeek": [
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML212",
    "origin": "Ханбумбат",
    "airline": "Хүннү Эйр",
    "startTime": "10:00",
    "daysOfWeek": [
      2
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "KAL2043",
    "origin": "Сөүл/Инчеон",
    "airline": "Korean Air",
    "startTime": "10:25",
    "daysOfWeek": [
      1,
      3,
      4,
      5,
      6,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2026-12-16",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "KAL2043",
    "origin": "Сөүл/Инчеон",
    "airline": "Korean Air",
    "startTime": "10:25",
    "daysOfWeek": [
      1,
      2,
      3,
      4,
      5,
      6,
      7
    ],
    "validFrom": "2026-12-17",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL082",
    "origin": "Мөрөн",
    "airline": "МИАТ",
    "startTime": "10:35",
    "daysOfWeek": [
      4,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-25",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "CCA901",
    "origin": "Бээжин/Капитал",
    "airline": "Air China",
    "startTime": "10:40",
    "daysOfWeek": [
      1,
      2,
      3,
      4,
      5,
      6,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML212",
    "origin": "Ханбумбат",
    "airline": "Хүннү Эйр",
    "startTime": "10:50",
    "daysOfWeek": [
      4
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MML212",
    "origin": "Ханбумбат",
    "airline": "Хүннү Эйр",
    "startTime": "11:00",
    "daysOfWeek": [
      1
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MML212",
    "origin": "Ханбумбат",
    "airline": "Хүннү Эйр",
    "startTime": "11:00",
    "daysOfWeek": [
      5
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MNG802",
    "origin": "Хөх хот",
    "airline": "Аэро Монголиа",
    "startTime": "11:00",
    "daysOfWeek": [
      1
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-24",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MNG802",
    "origin": "Хөх хот",
    "airline": "Аэро Монголиа",
    "startTime": "11:00",
    "daysOfWeek": [
      6
    ],
    "validFrom": "2026-10-31",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "CCA757",
    "origin": "Хөх хот",
    "airline": "Air China",
    "startTime": "12:00",
    "daysOfWeek": [
      1,
      2,
      3,
      4,
      5,
      6,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "CQH6519",
    "origin": "Шанхай/Пудон",
    "airline": "Spring Airlines",
    "startTime": "12:00",
    "daysOfWeek": [
      2,
      4,
      6
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML862",
    "origin": "Эрээн",
    "airline": "Хүннү Эйр",
    "startTime": "12:20",
    "daysOfWeek": [
      1,
      2,
      3,
      4,
      5,
      6,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "FOM7114",
    "origin": "Чойбалсан",
    "airline": "FOM",
    "startTime": "12:30",
    "daysOfWeek": [
      3,
      6
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "FOM7118",
    "origin": "Мөрөн",
    "airline": "FOM",
    "startTime": "12:30",
    "daysOfWeek": [
      1
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MGL032",
    "origin": "Ховд",
    "airline": "МИАТ",
    "startTime": "12:35",
    "daysOfWeek": [
      2,
      5
    ],
    "validFrom": "2026-10-27",
    "validTo": "2027-03-26",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MGL068",
    "origin": "Өлгий",
    "airline": "МИАТ",
    "startTime": "12:50",
    "daysOfWeek": [
      3,
      6
    ],
    "validFrom": "2026-10-28",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MGL224",
    "origin": "Бээжин/Капитал",
    "airline": "МИАТ",
    "startTime": "13:10",
    "daysOfWeek": [
      4
    ],
    "validFrom": "2026-10-29",
    "validTo": "2027-03-25",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL224",
    "origin": "Бээжин/Капитал",
    "airline": "МИАТ",
    "startTime": "13:50",
    "daysOfWeek": [
      1,
      3,
      6
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "JJA5203",
    "origin": "Сөүл/Инчеон",
    "airline": "Jeju Air",
    "startTime": "14:15",
    "daysOfWeek": [
      2,
      4,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "CUA807",
    "origin": "Ордос",
    "airline": "China United",
    "startTime": "15:00",
    "daysOfWeek": [
      2,
      4,
      6
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "CCA955",
    "origin": "Бээжин/Капитал",
    "airline": "Air China",
    "startTime": "15:05",
    "daysOfWeek": [
      1,
      3,
      5,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "CCA955",
    "origin": "Бээжин/Капитал",
    "airline": "Air China",
    "startTime": "15:05",
    "daysOfWeek": [
      2,
      4,
      6
    ],
    "validFrom": "2026-12-15",
    "validTo": "2027-01-30",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "FOM7116",
    "origin": "Даланзадгад",
    "airline": "FOM",
    "startTime": "16:00",
    "daysOfWeek": [
      7
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-21",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MGL302",
    "origin": "Сөүл/Инчеон",
    "airline": "МИАТ",
    "startTime": "16:05",
    "daysOfWeek": [
      1,
      2,
      3,
      4,
      5,
      6,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML302",
    "origin": "Шинэ Дели",
    "airline": "Хүннү Эйр",
    "startTime": "16:05",
    "daysOfWeek": [
      1
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "FOM7116",
    "origin": "Даланзадгад",
    "airline": "FOM",
    "startTime": "16:30",
    "daysOfWeek": [
      3
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MGL032",
    "origin": "Ховд",
    "airline": "МИАТ",
    "startTime": "16:30",
    "daysOfWeek": [
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-21",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "IAE232",
    "origin": "Эрхүү",
    "airline": "IrAero",
    "startTime": "16:40",
    "daysOfWeek": [
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-21",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "VJC5360",
    "origin": "На Транг",
    "airline": "VietJet Air",
    "startTime": "17:00",
    "daysOfWeek": [
      2,
      5
    ],
    "validFrom": "2026-12-18",
    "validTo": "2027-02-12",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "VJC5360",
    "origin": "На Транг",
    "airline": "VietJet Air",
    "startTime": "17:00",
    "daysOfWeek": [
      1
    ],
    "validFrom": "2026-12-21",
    "validTo": "2027-01-25",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL042",
    "origin": "Алтай",
    "airline": "МИАТ",
    "startTime": "17:20",
    "daysOfWeek": [
      2,
      6
    ],
    "validFrom": "2026-11-07",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MGL062",
    "origin": "Улаангом",
    "airline": "МИАТ",
    "startTime": "17:20",
    "daysOfWeek": [
      1,
      4
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-25",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "VJC5570",
    "origin": "Фукуок",
    "airline": "VietJet Air",
    "startTime": "17:30",
    "daysOfWeek": [
      2
    ],
    "validFrom": "2026-12-15",
    "validTo": "2027-02-09",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL298",
    "origin": "ХонгКонг",
    "airline": "МИАТ",
    "startTime": "17:40",
    "daysOfWeek": [
      1,
      2,
      3,
      4,
      5,
      6,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML852",
    "origin": "Хайлаар/Хөлөнбуйр",
    "airline": "Хүннү Эйр",
    "startTime": "17:40",
    "daysOfWeek": [
      1,
      5
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML882",
    "origin": "Манжуур",
    "airline": "Хүннү Эйр",
    "startTime": "17:40",
    "daysOfWeek": [
      3,
      6
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML412",
    "origin": "Алматы",
    "airline": "Хүннү Эйр",
    "startTime": "19:35",
    "daysOfWeek": [
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MNG602",
    "origin": "Сөүл/Инчеон",
    "airline": "Аэро Монголиа",
    "startTime": "20:00",
    "daysOfWeek": [
      1
    ],
    "validFrom": "2026-10-26",
    "validTo": "2027-03-22",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MNG602",
    "origin": "Сөүл/Инчеон",
    "airline": "Аэро Монголиа",
    "startTime": "20:00",
    "daysOfWeek": [
      3,
      6
    ],
    "validFrom": "2026-10-28",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MNG602",
    "origin": "Сөүл/Инчеон",
    "airline": "Аэро Монголиа",
    "startTime": "20:00",
    "daysOfWeek": [
      4
    ],
    "validFrom": "2026-12-17",
    "validTo": "2027-03-25",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MNG902",
    "origin": "Токио/Нарита",
    "airline": "Аэро Монголиа",
    "startTime": "20:30",
    "daysOfWeek": [
      2,
      5
    ],
    "validFrom": "2026-10-25",
    "validTo": "2026-12-13",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MNG902",
    "origin": "Токио/Нарита",
    "airline": "Аэро Монголиа",
    "startTime": "20:30",
    "daysOfWeek": [
      4
    ],
    "validFrom": "2026-12-17",
    "validTo": "2027-01-28",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MNG902",
    "origin": "Токио/Нарита",
    "airline": "Аэро Монголиа",
    "startTime": "20:30",
    "daysOfWeek": [
      4
    ],
    "validFrom": "2027-03-04",
    "validTo": "2027-03-25",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL092",
    "origin": "Даланзадгад",
    "airline": "МИАТ",
    "startTime": "20:35",
    "daysOfWeek": [
      5,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-26",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MGL502",
    "origin": "Токио/Нарита",
    "airline": "МИАТ",
    "startTime": "20:35",
    "daysOfWeek": [
      1,
      2,
      3,
      4,
      5,
      6,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 230
  },
  {
    "flightNo": "MML412",
    "origin": "Алматы",
    "airline": "Хүннү Эйр",
    "startTime": "20:55",
    "daysOfWeek": [
      2,
      4
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML214",
    "origin": "Ханбумбат",
    "airline": "Хүннү Эйр",
    "startTime": "21:10",
    "daysOfWeek": [
      5
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MGL702",
    "origin": "Бангкок",
    "airline": "МИАТ",
    "startTime": "21:55",
    "daysOfWeek": [
      3,
      6
    ],
    "validFrom": "2026-11-14",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL702",
    "origin": "Бангкок",
    "airline": "МИАТ",
    "startTime": "21:55",
    "daysOfWeek": [
      1
    ],
    "validFrom": "2026-11-16",
    "validTo": "2027-02-22",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML212",
    "origin": "Ханбумбат",
    "airline": "Хүннү Эйр",
    "startTime": "22:40",
    "daysOfWeek": [
      3
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MML212",
    "origin": "Ханбумбат",
    "airline": "Хүннү Эйр",
    "startTime": "22:40",
    "daysOfWeek": [
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "MML214",
    "origin": "Ханбумбат",
    "airline": "Хүннү Эйр",
    "startTime": "22:40",
    "daysOfWeek": [
      1
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  },
  {
    "flightNo": "AAR567",
    "origin": "Сөүл/Инчеон",
    "airline": "Asiana",
    "startTime": "23:05",
    "daysOfWeek": [
      1,
      3,
      6
    ],
    "validFrom": "2026-10-26",
    "validTo": "2026-12-16",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "KAL2045",
    "origin": "Сөүл/Инчеон",
    "airline": "Korean Air",
    "startTime": "23:05",
    "daysOfWeek": [
      1,
      6
    ],
    "validFrom": "2026-12-17",
    "validTo": "2027-03-27",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MGL224",
    "origin": "Бээжин/Капитал",
    "airline": "МИАТ",
    "startTime": "23:05",
    "daysOfWeek": [
      2,
      5,
      7
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-26",
    "domestic": false,
    "crowd": 150
  },
  {
    "flightNo": "MML216",
    "origin": "Ханбумбат",
    "airline": "Хүннү Эйр",
    "startTime": "23:10",
    "daysOfWeek": [
      5
    ],
    "validFrom": "2026-10-25",
    "validTo": "2027-03-27",
    "domestic": true,
    "crowd": 60
  }
];
