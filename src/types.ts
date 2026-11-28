export type PinCategory = 'hot' | 'event' | 'traffic' | 'late' | 'drivers';
export type DemandLevel = 'high' | 'medium' | 'low';
export type FilterKey = 'all' | 'hot' | 'event' | 'traffic' | 'late';
export type TabKey = 'map' | 'pickup' | 'chat' | 'schedule' | 'shift';
export type ReportType = 'hot' | 'drivers' | 'traffic' | 'late';

export interface Pin {
  id: string;
  name: string;
  category: PinCategory;
  demand: DemandLevel;
  tip: string;
  lat: number;
  lng: number;
  createdAt: number;
  confirmations: number;
  confirmedByMe: boolean;
  source: 'seed' | 'user';
  /** Эвентийн дуусах цаг (ms) — зөвхөн `event` ангилалд. */
  endsAt?: number;
}

export interface NewReport {
  type: ReportType;
  lat: number;
  lng: number;
  area?: string;
}

export interface UBEvent {
  id: string;
  name: string;
  venue: string;
  lat: number;
  lng: number;
  /** Тооцоолсон үзэгчийн тоо; тодорхойгүй бол null. */
  crowd: number | null;
  endsAt: number;
  tip: string;
  startsAt?: number;
  durationMin?: number;
  category?: string;
  ticketUrl?: string;
  /** 'ticket.mn' | 'manual' | undefined (жишээ өгөгдөл). */
  source?: string;
  /** Суудлын дүүргэлтийн тойм хувь (5-ын үржвэр); мэдэгдэхгүй бол null. */
  fillPct?: number | null;
}

export type FlightStatus = 'landing' | 'ontime' | 'delayed';

export interface Flight {
  id: string;
  flightNo: string;
  airline: string;
  from: string;
  eta: number;
  status: FlightStatus;
  delayMin?: number;
  tip: string;
}

export interface Train {
  id: string;
  trainNo: string;
  from: string;
  eta: number;
  tip: string;
}

export interface ShiftEntry {
  id: string;
  type: 'trip' | 'fuel';
  amount: number;
  at: number;
}

export interface Shift {
  startedAt: number | null;
  endedAt: number | null;
  entries: ShiftEntry[];
}
