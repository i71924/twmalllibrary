// 地圖「依品牌篩選」用（P1-8）：每個主品牌（含子品牌櫃位）開在哪些營業中商場。地圖頁輸入品牌時才載入。
// [id, 名稱, 其他名稱[], 商場 id[]]
import type { APIRoute } from 'astro';
import { masterRows } from '../lib/data';

export const GET: APIRoute = () => {
  const rows = masterRows().map(({ b, locs, children }) => [
    b.id,
    b.name,
    [...new Set([b.name_zh, ...b.aliases, ...children.flatMap((c) => [c.name, c.name_zh, ...c.aliases])].filter(Boolean))],
    [...new Set(locs.map((l) => l.mall.id))],
  ]);
  return new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
