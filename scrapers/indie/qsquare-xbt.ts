// 新美河購物廣場（京站小碧潭）：首頁「Food&Life」區塊列出品牌卡（div.mask 裡是品牌名、連到 action/Detail/<代碼>/），
// 樓層只在明細頁「➲ 5F／主題餐廳」，逐頁抓（約 30 頁）。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.qsquare.com.tw/xiaobitan/';

export default {
  hosts: ['www.qsquare.com.tw'],
  async scrape(idx) {
    const home = await getText(BASE);
    const cards = [...home.matchAll(/<a href="(https:\/\/www\.qsquare\.com\.tw\/xiaobitan\/action\/Detail\/\w+\/)"[^>]*>(?:(?!<\/a>)[\s\S])*?<div class="mask">\s*<p>([\s\S]*?)<\/p>/g)];
    const shops: FlatShop[] = [];
    const seen = new Set<string>();
    for (const [, url, raw] of cards) {
      if (seen.has(url)) continue;
      seen.add(url);
      const t = text(await getText(url)).replace(/\s+/g, ' ');
      const m = t.match(/➲\s*(?:\S*店\s*)?(B?\d+F)\s*[／/]\s*([^\s☎]*)/);
      const floor = m && floorId(m[1]);
      if (!floor) console.warn(`  （略過）${text(raw)}：明細頁沒有樓層`);
      if (floor) shops.push({ floor, name: text(raw), source_category: m[2] || null });
    }
    saveShops('qsquare-bitan', BASE, shops, idx);
  },
} satisfies Site;
