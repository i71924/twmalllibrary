// 招商開發清單的資料（品牌頁按下「看清單」才載入）：
// 每個業種中類 → 各商場裡這個業種的品牌。只含營業中、已收錄櫃位的商場。
// 品牌以主品牌列出（CHANEL BEAUTY 列為 CHANEL），業種照櫃位實際的品牌（彩妝櫃算彩妝）。
// 集合店／選品店／二手精品（tags: multibrand）不算同業（P1-9）。
// 商場：[id, 名稱, 縣市, 行政區, 類型, 營業中櫃位數, 品牌數, 緯度, 經度]
import type { APIRoute } from 'astro';
import { coverageOf, db, isActive, isMultibrand, lastChecked, masterCategory, openUnits } from '../lib/data';

export const GET: APIRoute = () => {
  const { malls, brandById } = db();
  const list = malls.filter((m) => isActive(m) && coverageOf(m) === 'listed');
  const brandIdx = new Map<string, number>();
  const brands: [string, string][] = [];
  const cats: Record<string, Record<number, number[]>> = {};
  const mallRows = list.map((m, mi) => {
    const seen = new Set<string>();
    const all = new Set<string>();
    for (const u of openUnits(m)) {
      const own = brandById.get(u.brands[0]);
      const brand = own && brandById.get(own.parent ?? own.id);
      if (!brand) continue;
      all.add(brand.id);
      const cat = own?.category ?? masterCategory(brand.id);
      if (!cat || isMultibrand(brand) || seen.has(cat + ' ' + brand.id)) continue;
      seen.add(cat + ' ' + brand.id);
      if (!brandIdx.has(brand.id)) brandIdx.set(brand.id, brands.push([brand.id, brand.name]) - 1);
      ((cats[cat] ??= {})[mi] ??= []).push(brandIdx.get(brand.id)!);
    }
    return [m.id, m.name, m.city, m.district ?? '', m.type, openUnits(m).length, all.size, m.geo?.[0] ?? null, m.geo?.[1] ?? null];
  });
  return new Response(JSON.stringify({ asOf: lastChecked(), malls: mallRows, brands, cats }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
