// 徐匯廣場：/search_store.php?page=N，每家 <h3>店名</h3> 後面有 store_floor_label「B1樂活主義」、store_type_label「輕食」。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.iplaza.com.tw/search_store.php';

export default {
  hosts: ['www.iplaza.com.tw'],
  async scrape(idx) {
    const first = await getText(BASE);
    const pages = Math.max(1, ...[...first.matchAll(/page=(\d+)/g)].map((m) => +m[1]));
    const shops: FlatShop[] = [];
    const themes: Record<string, string> = {};
    for (let p = 1; p <= pages; p++) {
      const html = p === 1 ? first : await getText(`${BASE}?page=${p}`);
      for (const m of html.matchAll(/<h3>([^<]{1,80})<\/h3>\s*<div class="store_information">\s*<label class="store_floor_label">([^<]*)<\/label>(?:<label class="store_type_label">([^<]*)<\/label>)?/g)) {
        const fl = m[2].trim();
        const floor = floorId(fl);
        if (!floor) continue;
        const theme = fl.replace(/^B?\d+F?/i, '').trim();
        if (theme) themes[floor] ??= theme;
        shops.push({ floor, name: text(m[1]), source_category: m[3]?.trim() || null });
      }
    }
    saveShops('iplaza', BASE, shops, idx, { themes });
  },
} satisfies Site;
