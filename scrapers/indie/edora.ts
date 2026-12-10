// 瀚星百貨 Édora Park（台北景美）：品牌專區頁依序是「3F-4F｜MUJI｜無印良品｜介紹」，樓層後面一段是品牌名。
// 樓層導覽頁是圖片，所以只收品牌專區列出的主力店；「星願廣場」是商場自營的親子廣場，略過。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://edora-park.com/brands/';
const SKIP = /星願廣場/;

export default {
  hosts: ['edora-park.com'],
  async scrape(idx) {
    const html = (await getText(URL)).replace(/<(script|style|nav|header|footer)[^>]*>[\s\S]*?<\/\1>/g, ' ');
    const parts = html.split(/<[^>]+>/).map((s) => text(s).trim()).filter(Boolean);
    const shops: FlatShop[] = [];
    for (let i = 0; i < parts.length - 1; i++) {
      const m = parts[i].match(/^(B?\d+F)(?:\s*-\s*B?\d+F)?$/);
      const floor = m && floorId(m[1]);
      if (floor && !SKIP.test(parts[i + 1])) shops.push({ floor, name: parts[i + 1] });
    }
    saveShops('edora-park', URL, shops, idx);
  },
} satisfies Site;
