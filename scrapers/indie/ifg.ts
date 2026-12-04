// iFG 遠雄廣場 3 館。
// 台中、新竹是同一套系統：buildingFrontCtrl/getBuildingAndFloor 給館棟樓層，
//   brandFrontCtrl/getBrandAndService/<館>/<樓層> 給該樓層品牌（JSON）。
// 汐止是另一套：Brand/brandAll?floor_id=N&dian_id=1 每層一頁，<h4> 是分類、figcaption <h2> 是品牌。
import { getText, decode } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

type Floor = { sn: number; floor_num: string; name: string };
type Building = { sn: number; name: string; floor: Floor[] };
type Brand = { brand_name: string; cat_name?: string; counter_num?: number | string };

async function newSystem(mallId: string, base: string, idx: Parameters<Site['scrape']>[0]) {
  const buildings: Building[] = JSON.parse(await getText(`${base}/buildingFrontCtrl/getBuildingAndFloor`));
  const shops: FlatShop[] = [];
  const themes: Record<string, string> = {};
  for (const b of buildings)
    for (const f of b.floor) {
      const floor = floorId(f.floor_num);
      if (!floor || /停車場/.test(f.name) && !/[^停車場\s/]/.test(f.name.replace(/停車場/g, ''))) continue;
      themes[floor] = f.name;
      const data = JSON.parse(await getText(`${base}/brandFrontCtrl/getBrandAndService/${b.sn}/${f.sn}`));
      for (const br of (data.brandList ?? []) as Brand[]) {
        const name = decode(br.brand_name ?? '').trim();
        if (name) shops.push({ floor, name, source_category: br.cat_name ?? null, unit_no: br.counter_num ? String(br.counter_num) : null });
      }
    }
  saveShops(mallId, `${base}/floor.html`, shops, idx, { themes });
}

async function xizhi(idx: Parameters<Site['scrape']>[0]) {
  const base = 'https://www.fg-retail.com.tw';
  const top = await getText(`${base}/Brand/brandAll?id=2&dian_id=1`);
  const tabs = [...top.matchAll(/brandAll\?floor_id=(\d+)&dian_id=1[^"]*"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2].trim()]);
  const shops: FlatShop[] = [];
  for (const [fid, label] of new Map(tabs)) {
    const floor = floorId(label);
    if (!floor) continue;
    const html = await getText(`${base}/Brand/brandAll?floor_id=${fid}&dian_id=1`);
    const list = html.slice(html.indexOf('floorList-brandLogoList'));
    let cat: string | null = null;
    for (const m of list.matchAll(/<h4>([^<]*)<\/h4>|<figcaption>\s*<h2>([^<]*)<\/h2>/g)) {
      if (m[1] !== undefined) cat = decode(m[1]).trim();
      else if (m[2]?.trim()) shops.push({ floor, name: decode(m[2]).trim(), source_category: cat });
    }
  }
  saveShops('ifg-xizhi', `${base}/Brand/brandAll?id=2&dian_id=1`, shops, idx);
}

export default {
  hosts: ['www.fg-retail.com.tw', 'taichung.fg-retail.com.tw', 'hsinchu.fg-retail.com.tw'],
  async scrape(idx) {
    await xizhi(idx);
    await newSystem('ifg-taichung', 'https://taichung.fg-retail.com.tw', idx);
    await newSystem('ifg-hsinchu', 'https://hsinchu.fg-retail.com.tw', idx);
  },
} satisfies Site;
