// 招商開發清單的資料（品牌頁按下「看清單」才載入）：
// 每個業種中類 → 各商場裡這個業種的品牌。只含營業中、已收錄櫃位的商場。
// 品牌以主品牌列出（CHANEL BEAUTY 列為 CHANEL），業種照櫃位實際的品牌（彩妝櫃算彩妝）。
import type { APIRoute } from 'astro';
import { coverageOf, db, isActive, lastChecked, masterCategory } from '../lib/data';

export const GET: APIRoute = () => {
  const { malls, brandById } = db();
  const list = malls.filter((m) => isActive(m) && coverageOf(m) === 'listed');
  const brandIdx = new Map<string, number>();
  const brands: [string, string][] = [];
  const cats: Record<string, Record<number, number[]>> = {};
  list.forEach((m, mi) => {
    const seen = new Set<string>();
    for (const b of m.buildings)
      for (const f of b.floors)
        for (const u of f.units) {
          if (u.closed_on) continue;
          const own = brandById.get(u.brands[0]);
          const brand = own && brandById.get(own.parent ?? own.id);
          const cat = own?.category ?? (brand && masterCategory(brand.id));
          if (!brand || !cat || seen.has(cat + ' ' + brand.id)) continue;
          seen.add(cat + ' ' + brand.id);
          if (!brandIdx.has(brand.id)) brandIdx.set(brand.id, brands.push([brand.id, brand.name]) - 1);
          ((cats[cat] ??= {})[mi] ??= []).push(brandIdx.get(brand.id)!);
        }
  });
  return new Response(
    JSON.stringify({ asOf: lastChecked(), malls: list.map((m) => [m.id, m.name, m.city, m.district ?? '']), brands, cats }),
    { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
  );
};
