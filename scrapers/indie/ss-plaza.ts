// 尚順育樂世界（苗栗頭份）：官網三頁都是 WordPress 作品集（每筆 article.w-grid-item），
// 文字「<店名> 尚順購物中心 1F …」「<店名> 尚順君樂飯店 ∣主題餐廳2F」→ 館別＋樓層。
// - 尚順購物中心頁：1F～7F 全部商店
// - 食尚饗宴頁：飯店主題餐廳、美食街（21風味館、STARBUCKS 與購物中心頁重複，只計一次）
// - 育樂天地設施簡介頁：只收「商店」（分類 109）、「餐飲」（91），以及「娛樂」（85）裡有電話的店家（湯姆熊歡樂世界）；
//   其他是樂園自營的遊樂設施（旋轉木馬、攀岩…），不算櫃位
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.ss-plaza.com.tw/';
const PAGES = [
  '%E5%B0%9A%E9%A0%86%E8%B3%BC%E7%89%A9%E4%B8%AD%E5%BF%83/', // 尚順購物中心
  '%e9%a3%9f%e5%b0%9a%e9%a5%97%e5%ae%b4/', // 食尚饗宴
  '%E5%B0%9A%E9%A0%86%E8%82%B2%E6%A8%82%E5%A4%A9%E5%9C%B0/%E8%A8%AD%E6%96%BD%E7%B0%A1%E4%BB%8B/', // 育樂天地設施簡介
];
const BUILDINGS: Record<string, string> = { hotel: '尚順君樂飯店', fun: '尚順育樂天地', mall: '尚順購物中心' };
const B_ID: Record<string, string> = { 君樂飯店: 'hotel', 育樂天地: 'fun', 購物中心: 'mall' };
const FUN_SHOP = new Set(['109', '91']); // 育樂天地的商店、餐飲
const FUN_PLAY = '85'; // 育樂天地的娛樂：多是另外付費的遊具，有電話的才是店家

export default {
  hosts: ['www.ss-plaza.com.tw'],
  async scrape(idx) {
    const shops: FlatShop[] = [];
    const seen = new Set<string>();
    for (const p of PAGES) {
      const html = await getText(BASE + p);
      for (const m of html.matchAll(/<article class="w-grid-item([^"]*)"([\s\S]*?)<\/article>/g)) {
        const t = text(m[2]).replace(/^.*?>\s*/, '').replace(/^More\s+/, '');
        const hit = t.match(/^(.+?)\s+尚順(君樂飯店|育樂天地|購物中心)\s*(?:∣\s*([^\s\d]*))?\s*(B?\d+F)/);
        if (!hit) continue;
        const building = B_ID[hit[2]];
        if (building === 'fun') {
          const cat = /us_portfolio_category-(\d+)/.exec(m[1])?.[1] ?? '';
          if (!FUN_SHOP.has(cat) && !(cat === FUN_PLAY && /\bphone\b/.test(t))) continue;
        }
        const floor = floorId(hit[4]);
        const key = `${building}|${floor}|${hit[1]}`;
        if (!floor || seen.has(key)) continue;
        seen.add(key);
        shops.push({ floor, name: hit[1], building, source_category: hit[3] || null });
      }
    }
    saveShops('ss-plaza', BASE + PAGES[0], shops, idx, { buildings: BUILDINGS });
  },
} satisfies Site;
