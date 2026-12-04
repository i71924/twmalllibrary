// 京站時尚廣場：購物 shopping-list.php、美食 food-list.php，各自依類別（?lv01_sel=<id>）列出「<i>樓層</i><p>品牌</p>」。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.qsquare.com.tw';

export default {
  hosts: ['www.qsquare.com.tw'],
  async scrape(idx) {
    const shops: FlatShop[] = [];
    for (const list of ['shopping-list.php', 'food-list.php']) {
      const first = await getText(`${BASE}/${list}`);
      // 類別選單：<a href="shopping-list.php?lv01_sel=<id>" ...>類別名</a>
      const cats = new Map([...first.matchAll(new RegExp(`href="${list.replace('.', '\\.')}\\?lv01_sel=(\\w+)"[^>]*>(?:<i[^>]*></i>)?([^<]+)<`, 'g'))].map((m) => [m[1], text(m[2])]));
      for (const [id, cat] of cats) {
        const html = await getText(`${BASE}/${list}?lv01_sel=${id}`);
        for (const m of html.matchAll(/<i>([^<]*)<\/i>\s*<p>([\s\S]*?)<\/p>/g)) {
          const floor = floorId(m[1]);
          const name = text(m[2].replace(/<span>[\s\S]*?<\/span>/, ''));
          if (floor && name) shops.push({ floor, name, source_category: cat });
        }
      }
    }
    saveShops('qsquare', `${BASE}/shopping-list.php`, shops, idx);
  },
} satisfies Site;
