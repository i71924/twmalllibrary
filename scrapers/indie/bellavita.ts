// BELLAVITA 寶麗廣塲：/cht/floor.php?f=<n> 每層一頁（f=2 是 B2 … f=9 是 6F），麵包屑「樓層導覽 > B2 美食廣場」，
// 品牌連結 store.php?d=N 的文字是「品牌名 中文介紹」，去掉尾端的中文介紹。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.bellavita.com.tw/cht';
const HAN = /^[\p{Script=Han}\p{P}\s&＆]+$/u;

// 「成真咖啡 創意咖啡 / 舒芙蕾 / 彩虹飯」→「成真咖啡」；英文部分保留
export function stripDesc(raw: string) {
  const t = raw.split(/\s+/).filter(Boolean);
  while (t.length > 1 && HAN.test(t[t.length - 1])) t.pop();
  while (t.length > 1 && /^[\/／|｜、,，]$/.test(t[t.length - 1])) t.pop();
  return t.join(' ');
}

export default {
  hosts: ['www.bellavita.com.tw'],
  async scrape(idx) {
    const shops: FlatShop[] = [];
    const themes: Record<string, string> = {};
    for (let f = 1; f <= 10; f++) {
      let html: string;
      try {
        html = await getText(`${BASE}/floor.php?f=${f}`);
      } catch {
        continue;
      }
      const crumb = html.match(/樓層導覽\s*(?:&gt;|>)\s*([^<]+)/);
      if (!crumb) continue;
      const label = text(crumb[1]);
      const floor = floorId(label);
      if (!floor) continue;
      themes[floor] = label.replace(/^\S+\s*/, '');
      for (const m of html.matchAll(/<a href="store\.php\?d=\d+"[^>]*class="res"[^>]*>([\s\S]*?)<\/a>/g)) {
        const raw = text(m[1]);
        if (/客服中心|INFORMATION CENTER/i.test(raw)) continue; // 商場服務台不是品牌
        const name = stripDesc(raw);
        if (name) shops.push({ floor, name });
      }
    }
    saveShops('bellavita', `${BASE}/floor.php`, shops, idx, { themes });
  },
} satisfies Site;
