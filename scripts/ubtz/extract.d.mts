export interface UbtzRow {
  date: string | null;
  trainNo: string | null;
  from: string | null;
  to: string;
  depTime: string | null;
  arrTime: string;
  source: string | null;
}
export interface UbtzTrain {
  trainNo: string;
  from: string | null;
  arrTimes: string[];
  timeStable: boolean;
  dates: string[];
  weekdays: number[];
  pattern: string;
}
export interface UbtzAnalysis {
  dates: string[];
  trains: UbtzTrain[];
  undated: number;
}
export interface UbtzCapture {
  url?: string;
  postData?: string | null;
  body: unknown;
}
export const KEY_PATTERNS: Record<string, RegExp>;
export const WEEKDAY_MN: string[];
export function isUb(s: unknown): boolean;
export function parseTime(v: unknown): { time: string; date: string | null } | null;
export function parseDate(v: unknown): string | null;
export function weekday(isoDate: string): number;
export function extractFromBody(body: unknown, ctx?: { url?: string; searchDate?: string | null }): UbtzRow[];
export function extractAll(captures: UbtzCapture[]): UbtzRow[];
export function analyze(rows: UbtzRow[]): UbtzAnalysis;
export function toCsv(rows: UbtzRow[]): string;
export function toMarkdown(result: UbtzAnalysis, rowCount: number): string;
