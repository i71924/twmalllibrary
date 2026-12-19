// 華山1914文化創意產業園區（台北中正）：「品好店」頁 media.huashan1914.com/w/huashan1914/stores 列出進駐店家，
// 每家一個明細頁，INFO 區塊寫「園區位置 中5A館 再製酒作業廠 營業時間 …」。
// 園區由多棟舊酒廠建物組成，官網只寫在哪一館、沒寫樓層：館別記在櫃號，樓層記 NA（顯示「樓層未標示」）。
import { decode, getText, text } from '../lib/http.ts';
import { saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://media.huashan1914.com';
const LIST = BASE + '/w/huashan1914/stores';

export default {
  hosts: ['media.huashan1914.com', 'www.huashan1914.com'],
  async scrape(idx) {
    const html = await getText(LIST);
    const shops: FlatShop[] = [];
    for (const m of html.matchAll(/<li id="store-\d+"[^>]*>\s*<a class="menu__link" href="([^"]+)">[\s\S]*?article-list-title">([^<]+)</g)) {
      const name = decode(m[2]).replace(/\s+/g, ' ').trim();
      const t = text(await getText(BASE + m[1])).replace(/\s+/g, ' ');
      const pos = /園區位置\s*(.+?)\s*(?:營業時間|洽詢電話|來華山)/.exec(t)?.[1]?.trim() || null;
      if (name) shops.push({ floor: 'NA', name, unit_no: pos });
    }
    saveShops('huashan1914', LIST, shops, idx, { labels: { NA: '樓層未標示' } });
  },
} satisfies Site;
