// 台北地下街：/zh-TW/home/shop_list?page=N 每頁 26 家（<h2>店名</h2>＋店號），整條地下街只有一層（B1）。
import { getText, text } from '../lib/http.ts';
import { saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'http://www.taipeimall.com.tw/zh-TW/home/shop_list';

export default {
  hosts: ['www.taipeimall.com.tw'],
  async scrape(idx) {
    const first = await getText(BASE);
    const pages = Math.max(1, ...[...first.matchAll(/shop_list\?page=(\d+)/g)].map((m) => +m[1]));
    const shops: FlatShop[] = [];
    for (let p = 1; p <= pages; p++) {
      const html = p === 1 ? first : await getText(`${BASE}?page=${p}`);
      for (const m of html.matchAll(/<h2>([\s\S]*?)<\/h2>[\s\S]*?店號:([^<]*)</g)) {
        const name = text(m[1]);
        if (name) shops.push({ floor: 'B1', name, unit_no: m[2].trim() || null });
      }
    }
    saveShops('taipei-mall', BASE, shops, idx);
  },
} satisfies Site;
