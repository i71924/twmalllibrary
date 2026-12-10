// 比漾廣場（新北永和）：品牌搜尋「依樓層」頁 brand-search/floor?floor_id=N，
// 品牌是 li.restaurant-item。span.floor-item.active 每頁都寫 1F（網站錯誤），
// 改用頁面第一張品牌卡的 <p class="location">B1 潮流風尚</p> 判斷樓層與主題。floor_id 不照樓層順序。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.beyondbeyond.com.tw/official/brand-search/floor';

export default {
  hosts: ['www.beyondbeyond.com.tw'],
  async scrape(idx) {
    // 選單由 JS 產生，靜態頁沒有連結；floor_id 目前是 1～8，多試幾個，沒有品牌的就跳過
    const ids = Array.from({ length: 12 }, (_, i) => i + 1);
    const shops: FlatShop[] = [];
    const themes: Record<string, string> = {};
    for (const id of ids) {
      const html = await getText(`${BASE}?floor_id=${id}`);
      const loc = text(html.match(/<p class="location">([\s\S]*?)<\/p>/)?.[1] ?? '').match(/^(B?\d+F?)\s*(.*)$/);
      const floor = loc && floorId(/F$/.test(loc[1]) ? loc[1] : `${loc[1]}F`);
      if (!floor) continue;
      if (loc[2]) themes[floor] = loc[2].replace(/\s*•\s*餐廳$/, '');
      for (const m of html.matchAll(/<li class="restaurant-item">([\s\S]*?)<\/li>/g)) shops.push({ floor, name: text(m[1]) });
    }
    saveShops('beyond-plaza', BASE, shops, idx, { themes });
  },
} satisfies Site;
