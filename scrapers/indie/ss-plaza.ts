// 尚順育樂世界（苗栗頭份）：官網只有「食尚饗宴」頁列出餐飲櫃位（WordPress 作品集，每筆 article.w-grid-item），
// 文字「<店名> 尚順君樂飯店 ∣主題餐廳2F」→ 館別＋樓層。購物中心其他商店官網沒有清單，只收餐飲。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://www.ss-plaza.com.tw/%e9%a3%9f%e5%b0%9a%e9%a5%97%e5%ae%b4/';
const BUILDINGS: Record<string, string> = { hotel: '尚順君樂飯店', fun: '尚順育樂天地', mall: '尚順購物中心' };
const B_ID: Record<string, string> = { 君樂飯店: 'hotel', 育樂天地: 'fun', 購物中心: 'mall' };

export default {
  hosts: ['www.ss-plaza.com.tw'],
  async scrape(idx) {
    const html = await getText(URL);
    const shops: FlatShop[] = [];
    for (const m of html.matchAll(/<article class="w-grid-item[\s\S]*?<\/article>/g)) {
      const t = text(m[0]).replace(/^More\s+/, '');
      const hit = t.match(/^(.+?)\s+尚順(君樂飯店|育樂天地|購物中心)\s*(?:∣\s*([^\s\d]*))?\s*(B?\d+F)/);
      if (!hit) continue;
      const floor = floorId(hit[4]);
      if (floor) shops.push({ floor, name: hit[1], building: B_ID[hit[2]], source_category: hit[3] || null });
    }
    saveShops('ss-plaza', URL, shops, idx, { buildings: BUILDINGS });
  },
} satisfies Site;
