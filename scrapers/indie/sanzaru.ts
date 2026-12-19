// 三猿廣場（新北板橋）：商場資訊頁分 4 個分類 p2_info.php?cid=1～4，
// 每頁清單 <li><div class="p2_num">B1</div><div class="p2_text"><a …>店名</a></div></li>。
// 側欄分類圖片的 alt 有誤（cid=4 是零售也寫「日式美食」），所以不記官網分類。
import { decode, getText } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.sanzaru.com.tw/';

export default {
  hosts: ['www.sanzaru.com.tw'],
  async scrape(idx) {
    const first = await getText(BASE + 'p2_info.php');
    const cids = [...new Set([...first.matchAll(/href="p2_info\.php\?cid=(\d+)"/g)].map((m) => m[1]))];
    const shops: FlatShop[] = [];
    for (const c of cids) {
      const html = await getText(`${BASE}p2_info.php?cid=${c}`);
      for (const m of html.matchAll(/<div class="p2_num">([^<]*)<\/div>\s*<div class="p2_text"><a[^>]*>([^<]+)<\/a>/g)) {
        const floor = floorId(decode(m[1]));
        const name = decode(m[2]).trim();
        if (floor && name) shops.push({ floor, name });
      }
    }
    saveShops('sanzaru', BASE + 'p2_info.php', shops, idx);
  },
} satisfies Site;
