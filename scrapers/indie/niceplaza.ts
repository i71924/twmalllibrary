// 耐斯廣場：/brand/floor?floor=<代碼>&page=N（代碼從選單取，每頁 12 筆），卡片有樓層 span 與 brand-list-name。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.niceplaza.com.tw';

export default {
  hosts: ['www.niceplaza.com.tw'],
  async scrape(idx) {
    const first = await getText(`${BASE}/brand/floor?floor=1`);
    const codes = [...new Set([...first.matchAll(/brand\/floor\?floor=(\d+)/g)].map((m) => m[1]))];
    const shops: FlatShop[] = [];
    for (const c of codes) {
      for (let p = 1; p < 20; p++) {
        const html = await getText(`${BASE}/brand/floor?floor=${c}&page=${p}`);
        const cards = [...html.matchAll(/icon_landmark\.svg"[^>]*>\s*([^<]+?)\s*<\/span>\s*<span class="brand-list-name[^"]*">([\s\S]*?)<\/span>/g)];
        for (const m of cards) {
          const floor = floorId(m[1]);
          if (floor) shops.push({ floor, name: text(m[2]) });
        }
        if (!new RegExp(`floor=${c}&amp;page=${p + 1}"`).test(html)) break;
      }
    }
    saveShops('niceplaza', `${BASE}/brand/floor`, shops, idx);
  },
} satisfies Site;
