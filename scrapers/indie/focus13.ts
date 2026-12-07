// FOCUS 13 珊瑚廣場：/brand.php 一頁列出全部品牌；樓層區塊標題「1F 潮礁風格」，品牌卡 c-product__content__title＋c-tag__item（類別）。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://www.focus13.com.tw/brand.php';

export default {
  hosts: ['www.focus13.com.tw'],
  async scrape(idx) {
    const html = await getText(URL);
    const shops: FlatShop[] = [];
    const themes: Record<string, string> = {};
    // 依樓層標題切段
    const parts = html.split(/<p class="brand__group__inner__title__main">/).slice(1);
    for (const p of parts) {
      const title = text(p.slice(0, p.indexOf('</p>')));
      const floor = floorId(title);
      if (!floor) continue;
      const theme = title.replace(/^\S+\s*/, '');
      themes[floor] = themes[floor] ? `${themes[floor]}・${theme}` : theme;
      for (const m of p.matchAll(/class="c-product__content__title">([\s\S]*?)<\/p>(?:[\s\S]*?class="c-tag__item">([\s\S]*?)<\/p>)?/g))
        shops.push({ floor, name: text(m[1]), source_category: m[2] ? text(m[2]) : null });
    }
    saveShops('focus13', URL, shops, idx, { themes });
  },
} satisfies Site;
