// 資料品質（P2-17）：商場基本資料的欄位來源、擷取日新舊。資料品質頁與商場頁共用。
import { db, coverageOf, isActive, lastChecked } from './data';
import type { FieldSource, Mall } from './schema';

export const FIELDS = ['opened', 'hours', 'phone', 'floor_area_ping', 'parking'] as const;
export type Field = (typeof FIELDS)[number];
export const FIELD_LABEL: Record<Field, string> = { opened: '開幕', hours: '營業時間', phone: '電話', floor_area_ping: '營業面積', parking: '停車位' };

const hasValue = (m: Mall, f: Field) => (f === 'parking' ? !!(m.parking.car || m.parking.motorcycle) : !!m[f]);

/** 這個商場有值的欄位，以及各自的來源（沒有紀錄是 null） */
export function mallFieldSources(m: Mall): { field: Field; src: FieldSource | null }[] {
  const rec = db().fieldSources.get(m.id) ?? {};
  return FIELDS.filter((f) => hasValue(m, f)).map((field) => ({ field, src: rec[field] ?? null }));
}

/** 擷取日距全站最新檢查日幾天（全站最新日當基準，建置日不同不影響） */
export const ageDays = (m: Mall) => Math.round((Date.parse(lastChecked()) - Date.parse(m.meta.last_checked)) / 864e5);
export const FRESH = [
  { key: 'week', label: '7 天內', test: (d: number) => d <= 7 },
  { key: 'twoweeks', label: '8～14 天', test: (d: number) => d > 7 && d <= 14 },
  { key: 'old', label: '超過 14 天', test: (d: number) => d > 14 },
];

/** 全站欄位來源統計：營業中商場 */
export function fieldStats() {
  const malls = db().malls.filter(isActive);
  return FIELDS.map((f) => {
    const rows = malls.flatMap((m) => mallFieldSources(m).filter((x) => x.field === f));
    return { field: f, label: FIELD_LABEL[f], filled: rows.length, sourced: rows.filter((x) => x.src).length, missing: malls.length - rows.length };
  });
}

export const listedActive = () => db().malls.filter((m) => isActive(m) && coverageOf(m) === 'listed');
