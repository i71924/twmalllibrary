// 蘭城新月廣場：/bds.aspx 全館品牌一覽，類別標題後面一行一個「1F&nbsp;<a href='brand.aspx?W_ID=…'>品牌</a>」。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

export default {
  hosts: ['www.lunaplaza.com.tw'],
  async scrape(idx) {
    const html = await getText('https://www.lunaplaza.com.tw/bds.aspx');
    const shops: FlatShop[] = [];
    for (const m of html.matchAll(/([A-Z]?\d+F)(?:&nbsp;|\s)*<a href='brand\.aspx\?W_ID=\d+'>([\s\S]*?)<\/a>/g)) {
      const floor = floorId(m[1]);
      if (floor) shops.push({ floor, name: text(m[2]) });
    }
    saveShops('lunaplaza', 'https://www.lunaplaza.com.tw/bds.aspx', shops, idx);
  },
} satisfies Site;
