// 義大世界購物廣場：/brand/type 一頁列出全部品牌，basic-info 第一行是「B區B1」（區＋樓層）或「義大時尚街」，第二行是品牌名。
import { getText, decode } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://www.edamall.com.tw/brand/type';
const BUILDINGS = { a: 'A區', b: 'B區', c: 'C區', street: '義大時尚街', plaza: '123廣場' };

export default {
  hosts: ['www.edamall.com.tw'],
  async scrape(idx) {
    const html = await getText(URL);
    const shops: FlatShop[] = [];
    for (const m of html.matchAll(/class="basic-info"[^>]*>\s*<p>([^<]*)<\/p>\s*<p>([^<]*)<\/p>/g)) {
      const loc = decode(m[1]).trim();
      const name = decode(m[2]).trim();
      if (!name) continue;
      const z = loc.match(/^([ABC])區(.+)$/);
      if (z) {
        const floor = floorId(z[2]);
        if (floor) shops.push({ floor, name, building: z[1].toLowerCase() });
      } else if (loc.includes('時尚街')) shops.push({ floor: '1F', name, building: 'street' });
      else if (loc.includes('123')) shops.push({ floor: '1F', name, building: 'plaza' });
    }
    saveShops('edamall', URL, shops, idx, { buildings: BUILDINGS });
  },
} satisfies Site;
