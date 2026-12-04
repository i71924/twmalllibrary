// NOKE 忠泰樂生活：/floor-guide?floor=<代碼> 每層一頁（代碼從選單取），品牌卡 store_title＋store_info「1F｜樂質感」。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://noke.jutretail.com.tw';

export default {
  hosts: ['noke.jutretail.com.tw'],
  async scrape(idx) {
    const first = await getText(`${BASE}/floor-guide?floor=3`);
    const codes = [...new Set([...first.matchAll(/floor-guide\?floor=(\d+)/g)].map((m) => m[1]))];
    const shops: FlatShop[] = [];
    const themes: Record<string, string> = {};
    for (const c of codes) {
      const html = c === '3' ? first : await getText(`${BASE}/floor-guide?floor=${c}`);
      for (const m of html.matchAll(/class="store_title">([\s\S]*?)<\/div>\s*<div class="store_info">([\s\S]*?)<\/div>/g)) {
        const [fl, theme] = text(m[2]).split(/[｜|]/);
        const floor = floorId(fl ?? '');
        if (!floor) continue;
        if (theme && !themes[floor]) themes[floor] = theme.trim();
        shops.push({ floor, name: text(m[1]) });
      }
    }
    saveShops('noke', `${BASE}/floor-guide`, shops, idx, { themes });
  },
} satisfies Site;
