// 夢時代購物中心（高雄，含相連的統一時代百貨高雄店）：/brand/Floor 是 Livewire 表格，每頁 10 筆，
// 一般 GET 加 ?page=N 就能翻頁（約 71 頁）。每列有類別、棟別（夢時代／統一時代百貨／戶外廣場）、樓層、樓層主題、品牌、櫃位編號。
// 營業時間、地址、電話在每頁頁尾。注意 www.dream-mall.com.tw 的憑證有問題，一律用 www.dreammall.com.tw。
import { getText, run, text } from './lib/http.ts';
import { loadBrandIndex, mergeMall, parseAddress, saveRaw, slugify, type ScrapedFloor, type ScrapedMall } from './lib/store.ts';

const BASE = 'https://www.dreammall.com.tw';
const LIST = `${BASE}/brand/Floor`;
const MAX_PAGES = 150; // 保險上限，正常約 71 頁

/** 官網棟別 → building id（遇到沒看過的棟別就用名稱產生 id） */
const BUILDINGS: Record<string, string> = { 夢時代: 'dreammall', 統一時代百貨: 'uni-kaohsiung', 戶外廣場: 'plaza' };
const ORDER = (f: string) => (f === 'RF' ? 99 : /^B(\d+)/.test(f) ? -parseInt(f.slice(1)) : parseInt(f));

type Row = { category: string | null; building: string; floor: string; floorName: string | null; name: string; unitNo: string | null };

/** 取某欄位 class 之後第一個 rwdContent 的文字 */
const col = (item: string, re: RegExp) => {
  const m = item.match(re);
  return m ? text(m[1]) || null : null;
};

function parseRows(html: string): Row[] {
  const body = html.split('class="tableBody"')[1] ?? '';
  return body
    .split(/<div class="item"/)
    .slice(1)
    .map((item) => ({
      category: col(item, /listType[\s\S]*?class="rwdContent">([\s\S]*?)<\/div>/),
      building: col(item, /listBuild[\s\S]*?class="rwdContent">([\s\S]*?)<\/div>/) ?? '',
      floor: (col(item, /class="floor">([\s\S]*?)<\/div>/) ?? '').toUpperCase().replace(/^(B\d+)F$/, '$1'),
      floorName: col(item, /class="floorName">([\s\S]*?)<\/div>/),
      name: col(item, /class="brandName[^"]*">([\s\S]*?)<\/div>/) ?? '',
      // 官網偶爾把電話填在櫃號欄，這種不當櫃號
      unitNo: col(item, /listBrandNum[\s\S]*?class="rwdContent[^"]*">([\s\S]*?)<\/div>/)?.replace(/^\(?0\d[\d()-]{6,}$/, '') || null,
    }))
    // 服務台、戶外廣場（表演空間）、挑空中庭不是櫃位
    .filter((r) => r.name && r.floor && !/顧客服務中心|服務台/.test(r.name) && !/^.{0,4}廣場$|^蛋型空間$/.test(r.name));
}

run(async () => {
  const idx = loadBrandIndex();
  const rows: Row[] = [];
  let first = '';
  for (let page = 1; page <= MAX_PAGES; page++) {
    const html = await getText(page === 1 ? LIST : `${LIST}?page=${page}`);
    if (page === 1) first = html;
    const got = parseRows(html);
    rows.push(...got);
    if (!got.length || !html.includes(`gotoPage(${page + 1})`)) break;
  }

  // 列表沒有固定排序，翻頁期間若資料變動可能重複；同棟同樓同品牌同櫃號只留一筆
  const seen = new Set<string>();
  const uniq = rows.filter((r) => {
    const k = [r.building, r.floor, r.name, r.unitNo].join('|');
    return seen.has(k) ? false : (seen.add(k), true);
  });
  if (uniq.length < rows.length) console.warn(`⚠ 夢時代：翻頁有 ${rows.length - uniq.length} 筆重複，已去除`);

  const byBuilding = new Map<string, Map<string, ScrapedFloor>>();
  for (const r of uniq) {
    const floors = byBuilding.get(r.building) ?? new Map<string, ScrapedFloor>();
    byBuilding.set(r.building, floors);
    const f = floors.get(r.floor) ?? { id: r.floor, label: r.floor, theme: r.floorName, shops: [] };
    floors.set(r.floor, f);
    f.shops.push({ name: r.name, unit_no: r.unitNo, source_category: r.category });
  }
  const buildings: ScrapedMall['buildings'] = [...byBuilding].map(([name, floors]) => ({
    id: BUILDINGS[name] ?? slugify(name),
    name,
    floors: [...floors.values()].sort((a, b) => ORDER(a.id) - ORDER(b.id)),
  }));
  buildings.sort((a, b) => Object.values(BUILDINGS).indexOf(a.id) - Object.values(BUILDINGS).indexOf(b.id));

  // 頁尾：營業時間（以 | 與換行分段）、地址（含郵遞區號與空格）、Tel
  const footer = first.match(/營業時間：<\/h3>([\s\S]*?)<\/ul>\s*<\/div>\s*<\/li>\s*<li>[\s\S]*?地址：<\/h3>([\s\S]*?)<\/ul>/);
  const hours = footer
    ? text(footer[1])
        .replace(/\s+/g, ' ')
        .replace(/(~\d{1,2}:\d{2})\s*\|?\s*/g, '$1\n')
        .replace(/\s*\|\s*/g, '\n')
        .trim() || null
    : null;
  const addrBlock = footer ? text(footer[2]) : '';
  const address = (addrBlock.match(/(\S{2}[市縣][\s\S]*?號)/)?.[1] ?? '').replace(/\s+/g, '');
  const phone = addrBlock.match(/Tel[：:]\s*(\(0\d\)\s*[\d-]{7,})/i)?.[1]?.replace(/\s+/g, '') ?? null;

  saveRaw('uni-president', 'dream-mall', {
    address,
    phone,
    hours,
    rows: uniq.length,
    buildings: buildings.map((b) => [b.name, b.floors.map((f) => [f.id, f.theme, f.shops.length])]),
  });

  const { city, district } = parseAddress(address);
  const n = buildings.reduce((k, b) => k + b.floors.reduce((j, f) => j + f.shops.length, 0), 0);
  const added = mergeMall(
    {
      base: {
        id: 'dream-mall',
        name: '夢時代購物中心',
        group: 'uni-president',
        type: 'shopping_mall',
        status: 'open',
        city,
        district,
        address,
        geo: null,
        phone,
        website: `${BASE}/`,
        opened: null,
        floor_area_ping: null,
        parking: { car: null, motorcycle: null, fee_note: null },
        hours,
        transit: null,
        operator: null,
        company: null,
      },
      sourceUrl: LIST,
      buildings,
    },
    idx,
  );
  console.log(`夢時代購物中心: ${n} 個櫃位，新增 ${added}`);
});
