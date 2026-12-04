// 台茂購物中心：brand.php?floor=<樓層代碼>&q=&scope= 列出該樓層的品牌（<a class="c-news__link" ... title="品牌">）；
// 樓層代碼在篩選表單的 radio（name="floor" value="110"）＋旁邊的樓層文字。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.taimall.com.tw';

export default {
  hosts: ['www.taimall.com.tw'],
  async scrape(idx) {
    const first = await getText(`${BASE}/brand.php`);
    const floors = new Map(
      [...first.matchAll(/name="floor" value="(\d+)">\s*<span[^>]*>([^<]+)<\/span>/g)].filter((m) => m[1] !== '0').map((m) => [m[1], m[2].trim()]),
    );
    const shops: FlatShop[] = [];
    for (const [code, label] of floors) {
      const html = await getText(`${BASE}/brand.php?floor=${code}&q=&scope=`);
      const floor = floorId(label);
      if (!floor) continue;
      for (const m of html.matchAll(/class="c-news__link"[^>]*title="([^"]+)"/g)) shops.push({ floor, name: text(m[1]) });
    }
    saveShops('taimall', `${BASE}/brand.php`, shops, idx);
  },
} satisfies Site;
