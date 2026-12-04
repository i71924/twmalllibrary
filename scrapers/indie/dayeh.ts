// 大葉高島屋：/stores/ 一頁列出全部店舖（<img alt="店名" class="store-list-image">），下方 text-fast-blue 是樓層。
import { getText, decode } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

export default {
  hosts: ['www.dayeh-takashimaya.com.tw'],
  async scrape(idx) {
    const html = await getText('https://www.dayeh-takashimaya.com.tw/stores/');
    const shops: FlatShop[] = [];
    for (const blk of html.split('<!-- start store item -->').slice(1)) {
      const name = decode(blk.match(/alt="([^"]*)" class="store-list-image"/)?.[1] ?? '');
      const floor = floorId(blk.match(/text-fast-blue">\s*([^<]+)</)?.[1] ?? '');
      if (floor && name) shops.push({ floor, name });
    }
    saveShops('dayeh-takashimaya', 'https://www.dayeh-takashimaya.com.tw/stores/', shops, idx);
  },
} satisfies Site;
