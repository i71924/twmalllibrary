// ATT 4 FUN：/floor 一頁含全部樓層；上方 <li data-level="N">樓層</li>，下方 <div class="items" data-level="N"> 裡的
// <h4 class="title">品牌</h4><span class="category">類別</span>。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

export default {
  hosts: ['www.att4fun.com.tw'],
  async scrape(idx) {
    const html = await getText('https://www.att4fun.com.tw/floor');
    const level = new Map([...html.matchAll(/<li data-level="(\d+)">([^<]+)<\/li>/g)].map((m) => [m[1], floorId(m[2])]));
    const shops: FlatShop[] = [];
    for (const blk of html.split('<div class="items" data-level="').slice(1)) {
      const floor = level.get(blk.match(/^(\d+)/)![1]);
      if (!floor) continue;
      for (const m of blk.matchAll(/<h4 class="title">([\s\S]*?)<\/h4>\s*<span class="category">([\s\S]*?)<\/span>/g))
        shops.push({ floor, name: text(m[1]), source_category: text(m[2]) || null });
    }
    saveShops('att4fun', 'https://www.att4fun.com.tw/floor', shops, idx);
  },
} satisfies Site;
