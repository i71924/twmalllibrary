// 林百貨：/floor.php 一頁列出 1F～6F，樓層標題 floor-title__main__floor（1F）＋floor-title__sub（台南好客廳），
// 品牌卡 c-floor__content__title。頂樓的神社、電梯井是古蹟參觀點，不是品牌。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://www.hayashi.com.tw/floor.php';
const SKIP = /^頂樓|神社|電梯井|瞭望台/;

export default {
  hosts: ['www.hayashi.com.tw'],
  async scrape(idx) {
    const html = await getText(URL);
    const shops: FlatShop[] = [];
    const themes: Record<string, string> = {};
    for (const p of html.split(/class="floor-title__main__floor">/).slice(1)) {
      const floor = floorId(text(p.slice(0, p.indexOf('<'))));
      if (!floor) continue;
      const sub = p.match(/class="floor-title__sub">([\s\S]*?)<\/h2>/);
      if (sub) themes[floor] = text(sub[1]);
      for (const m of p.matchAll(/class="c-floor__content__title">([\s\S]*?)<\/h3>/g)) {
        const name = text(m[1]);
        if (!SKIP.test(name)) shops.push({ floor, name });
      }
    }
    saveShops('hayashi', URL, shops, idx, { themes });
  },
} satisfies Site;
