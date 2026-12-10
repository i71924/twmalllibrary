// 桃知道 GELEVEN PLAZA（桃園藝文特區）：CYBERBIZ 網站，品牌介紹頁的內容藏在頁面 JSON，
// 依序是 dict_rich_text_title（品牌名）→ dict_rich_text_content（含「店櫃位置：影城棟1F」）。
// 樓層導覽頁列出各樓層的品牌介紹頁（影城棟、圖書館棟），逐頁抓。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.g11.com.tw';
const BUILDINGS: Record<string, string> = { cinema: '影城棟', library: '圖書館棟' };
const B_ID: Record<string, string> = { 影城棟: 'cinema', 圖書館棟: 'library' };

export default {
  hosts: ['www.g11.com.tw', 'g11.com.tw'],
  async scrape(idx) {
    const guide = await getText(`${BASE}/pages/${encodeURIComponent('樓層導覽｜桃知道全館')}`);
    const pages = new Set<string>();
    for (const m of guide.matchAll(/href="(\/pages\/[^"]*品牌介紹[^"]*)"/g)) pages.add(decodeURI(m[1]));
    for (const m of guide.matchAll(/href="(\/pages\/(?:%[0-9A-F]{2})+[^"]*)"/gi)) {
      const p = decodeURIComponent(m[1]);
      if (p.includes('品牌介紹')) pages.add(p);
    }
    const shops: FlatShop[] = [];
    for (const p of pages) {
      const html = await getText(BASE + p.split('/').map((s) => encodeURIComponent(s)).join('/'));
      // 頁面本身的館棟與樓層（網址「影城棟4f」），內文沒寫位置時（例如威秀影城）用這個
      const pageLoc = p.match(/(影城棟|圖書館棟)(\d+)f/i);
      let name: string | null = null;
      for (const m of html.matchAll(/"dict_rich_text_(title|content)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
        const v = text(JSON.parse(`"${m[2]}"`));
        if (m[1] === 'title') { name = v; continue; }
        const loc = v.match(/(?:店櫃|所在)位置\s*[:：]\s*(影城棟|圖書館棟)\s*(B?\d+F)/);
        if (!name || /品牌導覽|展演廳|^B?\d+F\s/.test(name)) continue; // 展演廳是商場自營空間
        const [bName, fl] = loc ? [loc[1], loc[2]] : pageLoc ? [pageLoc[1], `${pageLoc[2]}F`] : [null, null];
        if (!bName || !fl) continue;
        const floor = floorId(fl);
        if (floor) shops.push({ floor, name, building: B_ID[bName] });
        name = null;
      }
    }
    saveShops('g11', `${BASE}/pages/${encodeURIComponent('樓層導覽｜桃知道全館')}`, shops, idx, { buildings: BUILDINGS });
  },
} satisfies Site;
