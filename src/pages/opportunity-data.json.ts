// 招商開發清單的資料（品牌頁按下「看清單」才載入）：
// 每個業種中類 → 各商場裡這個業種的品牌。只含營業中、已收錄櫃位的商場。
import type { APIRoute } from 'astro';
import { coverageOf, db, isActive, lastChecked } from '../lib/data';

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
          const brand = brandById.get(u.brands[0]);
          if (!brand?.category || seen.has(brand.id)) continue;
          seen.add(brand.id);
          if (!brandIdx.has(brand.id)) brandIdx.set(brand.id, brands.push([brand.id, brand.name]) - 1);
          ((cats[brand.category] ??= {})[mi] ??= []).push(brandIdx.get(brand.id)!);
        }
  });
  return new Response(
    JSON.stringify({ asOf: lastChecked(), malls: list.map((m) => [m.id, m.name, m.city, m.district ?? '']), brands, cats }),
    { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
  );
};
