// Big City 遠東巨城購物中心（新竹）：樓層導覽每層一頁 /bigcity/Floor/<樓層>，
// 平面圖標記 <a dd-name="…" dd-floor="1F" dd-cate="進口服飾">（電腦版、手機版各一份，依名稱去重）。
// 同棟的遠東SOGO 新竹店另有官網，由 sogo 擷取程式處理。
import { decode, getText } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.febigcity.com/bigcity/Floor/';

export default {
  hosts: ['www.febigcity.com'],
  async scrape(idx) {
    const first = await getText(BASE + '1F');
    const floors = [...new Set([...first.matchAll(/href="\/bigcity\/Floor\/([^"]+)"/g)].map((m) => m[1]))];
    const shops: FlatShop[] = [];
    const seen = new Set<string>();
    for (const f of floors) {
      const html = f === '1F' ? first : await getText(BASE + f);
      for (const m of html.matchAll(/dd-name="([^"]*)"\s*dd-floor="([^"]*)"[\s\S]*?dd-cate="([^"]*)"/g)) {
        const name = decode(m[1]).replace(/\s+/g, ' ').trim();
        const floor = floorId(decode(m[2]).trim());
        if (!name || !floor || seen.has(`${floor}|${name}`)) continue;
        seen.add(`${floor}|${name}`);
        shops.push({ floor, name, source_category: decode(m[3]).trim() || null });
      }
    }
    saveShops('big-city', BASE + '1F', shops, idx);
  },
} satisfies Site;
