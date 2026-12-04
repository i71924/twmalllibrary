// 義享時尚廣場：/floorguide/floor?code=floora01…09 每層一頁，<p class="brand-sort">類別</p> 後接品牌卡
// <a class="title"><span class="floor">B1F</span>品牌</a>。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.esky-mall.com.tw';

export default {
  hosts: ['www.esky-mall.com.tw'],
  async scrape(idx) {
    const shops: FlatShop[] = [];
    for (let i = 1; i <= 9; i++) {
      const html = await getText(`${BASE}/floorguide/floor?code=floora0${i}`);
      let cat: string | null = null;
      for (const m of html.matchAll(/class="brand-sort">([^<]*)<|class="title">\s*<span class="floor">([^<]+)<\/span>([^<]+)</g)) {
        if (m[1] != null) cat = text(m[1]);
        else {
          const floor = floorId(m[2]);
          if (floor) shops.push({ floor, name: text(m[3]), source_category: cat });
        }
      }
    }
    saveShops('eskymall', `${BASE}/Trans/FLOORPLAN1`, shops, idx);
  },
} satisfies Site;
