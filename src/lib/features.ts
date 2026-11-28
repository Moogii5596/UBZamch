import type { TabKey } from '../types';

/**
 * Түр нуусан табууд. Код, өгөгдөл хэвээр — буцааж гаргахдаа энэ жагсаалтаас хасахад л хангалттай.
 * «Хүргэлт» нуугдсан үед Радар дээрх хүргэлтийн дуудлагын цэгүүд мөн харагдахгүй.
 */
export const HIDDEN_TABS: readonly TabKey[] = ['pickup', 'chat', 'shift'];

export const isTabHidden = (tab: TabKey): boolean => HIDDEN_TABS.includes(tab);
