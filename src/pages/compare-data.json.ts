// 商場比較頁用的資料（建置時產生靜態 JSON，瀏覽器端讀取後比對）。
// 為了檔案小：品牌只存一次（名稱、大類），各商場只存品牌的索引。
import type { APIRoute } from 'astro';
import { CATEGORY_COLOR, categoryMix, coverageOf, db, floorCount, isActive, lastChecked, LEVEL_LABEL, levelOf, MALL_TYPE, masterCategory, masterOf, ownerOf } from '../lib/data';

export const GET: APIRoute = () => {
  const { malls, brands, categories } = db();
  // 口徑同比較頁：營業中（含整修中）且已收錄櫃位
  const open = malls.filter((m) => isActive(m) && coverageOf(m) === 'listed');
  const used = new Set<string>();
  const mallBrands = new Map<string, string[]>();
  for (const m of open) {
    const ids = new Set<string>();
    // 以主品牌比對重疊（A 館的 NIKE KIDS 和 B 館的 NIKE 算同一品牌）
    for (const b of m.buildings) for (const f of b.floors) for (const u of f.units) if (!u.closed_on) for (const id of u.brands) ids.add(masterOf(id));
    mallBrands.set(m.id, [...ids]);
    ids.forEach((id) => used.add(id));
  }
  const brandList = brands.filter((b) => used.has(b.id)).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant', { sensitivity: 'base' }));
  const index = new Map(brandList.map((b, i) => [b.id, i]));

  // 同類型平均：每個商場先算各大類占比，再對同類型的商場取平均（大商場不會蓋過小商場）
  const typeAvg: Record<string, { n: number; mix: Record<string, number> }> = {};
  for (const m of open) {
    const mix = categoryMix(m);
    if (!mix.total) continue;
    const t = (typeAvg[MALL_TYPE[m.type]] ??= { n: 0, mix: {} });
    t.n++;
    for (const r of mix.rows) t.mix[r.code] = (t.mix[r.code] ?? 0) + r.n / mix.total;
    t.mix[''] = (t.mix[''] ?? 0) + mix.other / mix.total;
  }
  for (const t of Object.values(typeAvg)) for (const k of Object.keys(t.mix)) t.mix[k] = t.mix[k] / t.n;

  return new Response(
    JSON.stringify({
      asOf: lastChecked(),
      typeAvg,
      categories: categories.map((c) => ({ code: c.code, name: c.name, icon: c.icon, color: CATEGORY_COLOR[c.code] ?? '#999' })),
      // [id, 名稱, 大類]
      brands: brandList.map((b) => [b.id, b.name, masterCategory(b.id)?.split('.')[0] ?? '']),
      // 營業中但櫃位尚未收錄的商場：商圈查詢要算進商場數（標示未收錄），不能比較櫃位
      // [id, 名稱, 類型, 緯度, 經度, 完整度說明]
      unlisted: malls
        .filter((m) => isActive(m) && coverageOf(m) !== 'listed' && m.geo)
        .map((m) => [m.id, m.name, MALL_TYPE[m.type], m.geo![0], m.geo![1], LEVEL_LABEL[levelOf(m)]]),
      malls: open.map((m) => {
        const mix = categoryMix(m);
        const { conglomerate, company } = ownerOf(m);
        return {
          id: m.id,
          name: m.name,
          city: m.city,
          district: m.district,
          type: MALL_TYPE[m.type],
          geo: m.geo,
          units: mix.total,
          ...(levelOf(m) === 'partial' ? { partial: true } : {}),
          floors: floorCount(m),
          // 基本資料對照（P1-10）：沒有資料時是 null，頁面顯示「未提供」
          level: LEVEL_LABEL[levelOf(m)],
          opened: m.opened,
          area: m.floor_area_ping,
          group: conglomerate?.name ?? company?.name ?? null,
          car: m.parking.car,
          moto: m.parking.motorcycle,
          parkingNote: m.parking_note,
          mix: Object.fromEntries([...mix.rows.map((r) => [r.code, r.n]), ['', mix.other]]),
          brands: mallBrands.get(m.id)!.map((id) => index.get(id)!).sort((a, b) => a - b),
        };
      }),
    }),
    { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
  );
};
