// 大江購物中心：每層一頁（/newweb/1F.html…5F.html、GBF.html＝地下美食街，當作 B1），
// 頁面右側「●類別」後面接該類別的品牌連結（ASP.NET __doPostBack 按鈕）。
import { getText, text } from '../lib/http.ts';
import { saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.metrowalk.com.tw/newweb';
const FLOORS: [string, string][] = [['1F', '1F'], ['2F', '2F'], ['3F', '3F'], ['4F', '4F'], ['5F', '5F'], ['GBF', 'B1']];

export default {
  hosts: ['www.metrowalk.com.tw'],
  async scrape(idx) {
    const shops: FlatShop[] = [];
    for (const [page, floor] of FLOORS) {
      const html = await getText(`${BASE}/${page}.html`);
      // 依出現順序走過「●類別」標題與品牌按鈕
      let cat: string | null = null;
      for (const m of html.matchAll(/●([^<]+)<|btnShowBigContent','?'?\)?"?>([^<]+)<\/a>/g)) {
        if (m[1]) cat = text(m[1]);
        else if (m[2]) shops.push({ floor, name: text(m[2]).replace(/\s*\(\d{3,4}\s*OPEN\)$/i, ''), source_category: cat });
      }
    }
    saveShops('metrowalk', `${BASE}/1F.html`, shops, idx);
  },
} satisfies Site;
