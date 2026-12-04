// 老虎城購物中心：/brands/ 一頁列出全部品牌，<div class="dir-item" data-floors="2F"> 裡的 <div class="brow-name">品牌</div>。
// 同一品牌跨樓層時 data-floors 會是「1F,2F」，取第一個。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

export default {
  hosts: ['www.tigercity.com.tw'],
  async scrape(idx) {
    const html = await getText('https://www.tigercity.com.tw/brands/');
    const shops: FlatShop[] = [];
    for (const blk of html.split('<div class="dir-item" ').slice(1)) {
      const floor = floorId(blk.match(/data-floors="([^"]*)"/)?.[1]?.split(/[,\s]/)[0] ?? '');
      const name = text(blk.match(/class="brow-name">([\s\S]*?)<\/div>/)?.[1] ?? '');
      if (floor && name) shops.push({ floor, name });
    }
    saveShops('tigercity', 'https://www.tigercity.com.tw/brands/', shops, idx);
  },
} satisfies Site;
