// 6+PLAZA 廣場（竹北）：樓層介紹 article_d.php?tb=2&id=165 一頁列出全部樓層；
// 手機版區塊（tabs visible-xs）每層一個 tab_title「B1樓」，櫃位名稱在 class="s_title"（li 或 div）。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://www.6plaza.com.tw/article_d.php?lang=tw&tb=2&id=165';

export default {
  hosts: ['www.6plaza.com.tw'],
  async scrape(idx) {
    const html = await getText(URL);
    const i = html.indexOf('class="tabs visible-xs"');
    if (i < 0) throw new Error('找不到樓層區塊（網頁結構可能改了）');
    const shops: FlatShop[] = [];
    for (const p of html.slice(i).split(/class="tab_title">/).slice(1)) {
      const floor = floorId(text(p.slice(0, p.indexOf('<'))));
      if (!floor) continue;
      for (const m of p.matchAll(/<(li|div) class="s_title">([\s\S]*?)<\/\1>/g)) shops.push({ floor, name: text(m[2]) });
    }
    saveShops('6plaza', URL, shops, idx);
  },
} satisfies Site;
