// 春大直 CHUNPLACE（台北大直）：floor-guide 頁的文字依序是「1F｜主廚市場 CHEF MARKET｜BAR SALUD｜…｜2F｜…」。
// 2F 藏廊、3F 極聚場是商場自營的展演／活動空間，1F「主廚市場」是內含多家店的市場區域名稱，都不是品牌，略過。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://www.chunplace.com.tw/floor-guide';
const SKIP = /藏廊|聚場|主廚市場/;

export default {
  hosts: ['www.chunplace.com.tw'],
  async scrape(idx) {
    const html = (await getText(URL)).replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, ' ');
    const parts = html.split(/<[^>]+>/).map((s) => text(s).replace(/\s+/g, ' ').trim()).filter(Boolean);
    const start = parts.findIndex((s) => /樓\s*層\s*指\s*引/.test(s));
    const shops: FlatShop[] = [];
    let floor: string | null = null;
    for (const s of parts.slice(start + 1)) {
      if (s === '關於我們') break;
      if (/^B?\d+F$/.test(s)) { floor = floorId(s); continue; }
      if (floor && !SKIP.test(s)) shops.push({ floor, name: s });
    }
    saveShops('chunplace', URL, shops, idx);
  },
} satisfies Site;
