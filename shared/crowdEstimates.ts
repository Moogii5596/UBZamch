/**
 * Тооцоолсон хүний тооны НЭГ тохиргоо — нисэх буудлын ирэх нислэг.
 * Хүснэгтэд суудлын тоо байхгүй тул эдгээр нь таамаг. Үе шат 4-ийн жолоочийн баталгаажуулалт (админы
 * «таамаг ↔ баталгаажуулалт» харьцуулалт)-аар эндээс засна; апп ажиллах үедээ ЭНЭ утгыг хэрэглэнэ
 * (`ubzamch_transport_schedules.crowd_estimate` нь импортын үеийн хуулбар).
 */

export interface FlightCrowdInput {
  flightNo: string;
  origin: string;
  domestic: boolean;
}

export const FLIGHT_CROWD = {
  /** Дотоод нислэг (жижиг онгоц). */
  domestic: 60,
  /** Олон улсын нислэг — анхдагч. */
  international: 150,
  /** МИАТ-ын холын (өргөн их биетэй) нислэг. */
  longHaul: 230,
} as const;

/** МИАТ-ын холын нислэгийн хаанаас (эхлэлээр нь таана). */
export const LONG_HAUL_ORIGINS = ['Франкфурт', 'Истанбул', 'Токио'] as const;

/**
 * Нислэг тус бүрийн залруулга (Үе шат 4-ийн өгөгдлөөр): `{ 'KAL2043': 180 }`.
 * Хоосон бол дээрх ангиллын утга.
 */
export const FLIGHT_CROWD_OVERRIDES: Readonly<Record<string, number>> = {};

export function estimateFlightCrowd(f: FlightCrowdInput): number {
  const override = FLIGHT_CROWD_OVERRIDES[f.flightNo];
  if (override !== undefined) return override;
  if (f.domestic) return FLIGHT_CROWD.domestic;
  if (f.flightNo.startsWith('MGL') && LONG_HAUL_ORIGINS.some((o) => f.origin.startsWith(o))) return FLIGHT_CROWD.longHaul;
  return FLIGHT_CROWD.international;
}
