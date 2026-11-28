import type { TabKey } from '../types';

/**
 * Түр нуусан табууд. Код, өгөгдөл хэвээр — буцааж гаргахдаа энэ жагсаалтаас хасахад л хангалттай.
 * «Хүргэлт» нуугдсан үед Радар дээрх хүргэлтийн дуудлагын цэгүүд мөн харагдахгүй.
 */
export const HIDDEN_TABS: readonly TabKey[] = ['pickup', 'chat', 'shift'];

export const isTabHidden = (tab: TabKey): boolean => HIDDEN_TABS.includes(tab);

/**
 * Анхны нээлтийн «Хаалттай туршилт (Beta)» зөвшөөрлийн цонх. Унтраалттай үед цонх гарахгүй бөгөөд
 * шинэ хэрэглэгчийн зан төлөвийн бүртгэл асахгүй (өмнө нь «Зөвшөөрөөд эхлэх» дарсан төхөөрөмж хэвээр бүртгэгдэнэ).
 */
export const SHOW_BETA_CONSENT = false;
