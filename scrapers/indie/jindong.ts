// 金東購物商場：/floor 每層一區 <div data-id="floor_2f" class="floor-flex floor_list">，櫃位 <a … data-store="店名" data-phone="…">。
import { getText, decode } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

export default {
  hosts: ['jindong-shoppingmall.com.tw'],
  async scrape(idx) {
    const html = await getText('https://jindong-shoppingmall.com.tw/floor');
    const shops: FlatShop[] = [];
    for (const blk of html.split('data-id="floor_').slice(1)) {
      const floor = floorId(blk.match(/^(\w+)"/)![1]);
      if (!floor) continue;
      for (const m of blk.matchAll(/data-store="([^"]+)"/g)) shops.push({ floor, name: decode(m[1]) });
    }
    saveShops('jindong', 'https://jindong-shoppingmall.com.tw/floor', shops, idx);
  },
} satisfies Site;
