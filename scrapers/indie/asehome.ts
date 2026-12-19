// 日月光國際家飾館（新北汐止）：官網「廠商品牌」頁一頁列完，每家「店名 → 展間：C2011／C2012」。
// 展間編號＝區（A～F）＋樓層一碼＋編號，例如 C3005 是 3 樓（大雅齋自述「三樓」相符）。
// 一個品牌跨樓層時每層各記一櫃，展間編號寫在櫃號。
import { getText, text } from '../lib/http.ts';
import { saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://www.asehome.com/brandlists';

export default {
  hosts: ['www.asehome.com'],
  async scrape(idx) {
    const html = await getText(URL);
    const lines = text(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ''))
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean);
    const shops: FlatShop[] = [];
    lines.forEach((line, i) => {
      const m = /^展間[：:]\s*(.+)$/.exec(line);
      if (!m || i === 0) return;
      const name = lines[i - 1];
      const codes = m[1].split(/\s*[／/]\s*/).map((c) => c.trim()).filter(Boolean);
      const byFloor = new Map<string, string[]>();
      for (const c of codes) {
        const f = /^[A-F](\d)\d{3}/.exec(c)?.[1];
        if (f) byFloor.set(`${f}F`, [...(byFloor.get(`${f}F`) ?? []), c]);
      }
      for (const [floor, cs] of byFloor) shops.push({ floor, name, unit_no: cs.join('、') });
    });
    saveShops('asehome', URL, shops, idx);
  },
} satisfies Site;
