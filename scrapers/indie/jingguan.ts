// 晶冠廣場（新北新莊）：每層一頁 floor.php、floor2.php…，頁首標題「1F 金色三麥/Dor cafe」「3F~4F 國賓影城」。
// 全館只有餐廳、喜宴會館、影城、飯店幾家，跨樓層的取最低樓層。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.jingguan.com.tw/';

export default {
  hosts: ['www.jingguan.com.tw'],
  async scrape(idx) {
    const home = await getText(BASE);
    const pages = [...new Set([...home.matchAll(/href="(floor\d*\.php)"/g)].map((m) => m[1]))];
    const shops: FlatShop[] = [];
    for (const p of pages) {
      const t = text(await getText(BASE + p)).replace(/\s+/g, ' ');
      // 麵包屑「首頁 樓層介紹 1F 金色三麥/Dor cafe」
      const m = t.match(/首頁\s*樓層介紹\s*(B?\d+)F?(?:\s*[~～-]\s*\d+F)?\s+(.+?)\s+B?\d+(?:\s*[~～-]\s*\d+)?F\s/);
      if (!m) continue;
      const floor = floorId(`${m[1]}F`);
      if (!floor) continue;
      for (const name of m[2].split('/')) if (name.trim()) shops.push({ floor, name: name.trim() });
    }
    saveShops('jingguan', BASE + 'floor.php', shops, idx);
  },
} satisfies Site;
