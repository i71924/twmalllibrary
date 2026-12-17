// 站內搜尋的資料（P0-6）：只放名稱、別名和結果要顯示的摘要，不放頁面內容。
// 商場：[id, 名稱, 其他名稱[], 縣市, 行政區, 狀態, 摘要, 集團]
// 品牌（主品牌，子品牌名稱併入）：[id, 名稱, 其他名稱[], 商場數, 縣市數, 業種, 落點（≤3 個商場才列）[], 業種代碼, 子品牌數, 字首]
// 品牌總覽（/brands/）也用這份資料分頁顯示
import type { APIRoute } from 'astro';
import { LEVEL_LABEL, db, initialOf, levelOf, masterRows, openUnits, ownerOf } from '../lib/data';

export const GET: APIRoute = () => {
  const { malls, categoryName, groupById } = db();
  const mallRows = malls.map((m) => {
    const lv = levelOf(m);
    const n = openUnits(m).length;
    const info = lv === 'complete' || lv === 'partial' ? `${n.toLocaleString()} 個櫃位${lv === 'partial' ? '（部分收錄）' : ''}` : LEVEL_LABEL[lv];
    const { company, conglomerate } = ownerOf(m);
    const other = [m.short_name, ...m.aliases].filter(Boolean);
    const owner = [groupById.get(m.group)?.name, conglomerate?.name, company?.short_name].filter(Boolean).join(' ');
    return [m.id, m.name, other, m.city, m.district ?? '', lv, info, owner];
  });
  const brandRows = masterRows().map(({ b, locs, malls: n, children, category }) => {
    const other = [b.name_zh, ...b.aliases, ...children.flatMap((c) => [c.name, c.name_zh, ...c.aliases])].filter((x): x is string => !!x);
    const cities = new Set(locs.map((l) => l.mall.city)).size;
    const where = n <= 3 ? [...new Set(locs.map((l) => `${l.mall.name} ${l.floor.label}`))].slice(0, 4) : [];
    return [b.id, b.name, [...new Set(other)], n, cities, category ? categoryName.get(category)?.name ?? '' : '', where, category ?? '', children.length, initialOf(b.name)];
  });
  return new Response(JSON.stringify({ malls: mallRows, brands: brandRows }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
