// 三創生活園區：floor_brand_search.html 一頁列出全部店家卡片（f-teg 是樓層、h5 是店名），要依分類（?category=）逐頁抓。
import { getText, decode } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://www.syntrend.com.tw/floor_brand_search.html';

export default {
  hosts: ['www.syntrend.com.tw'],
  async scrape(idx) {
    const shops: FlatShop[] = [];
    // 預設頁只顯示部分店家，要逐一分類抓再去重（saveShops 依品牌去重）
    const top = await getText(URL);
    const cats = [...new Set([...top.matchAll(/floor_brand_search\.html\?category=([^"]+)"/g)].map((m) => decode(m[1])))];
    for (const cat of cats) {
      const html = await getText(`${URL}?category=${encodeURIComponent(cat)}`);
      for (const blk of html.split('class="store_card').slice(1)) {
        const floor = floorId(blk.match(/f-teg"><span>([^<]+)</)?.[1] ?? '');
        const name = decode(blk.match(/<h5>([^<]+)<\/h5>/)?.[1] ?? '').trim();
        if (floor && name) shops.push({ floor, name, source_category: cat });
      }
    }
    saveShops('syntrend', URL, shops, idx);
  },
} satisfies Site;
