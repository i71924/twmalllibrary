// FOCUS 時尚流行館（台南）：/brand.php 依樓層分區（<p class="brand__inner__box__title__main">2F質感選物</p>），
// 區內品牌卡 <p class="c-tag__item">類別</p><h3 class="c-news__content__title">品牌</h3>。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

export default {
  hosts: ['www.focusquare.com.tw'],
  async scrape(idx) {
    const html = await getText('https://www.focusquare.com.tw/brand.php');
    const shops: FlatShop[] = [];
    const themes: Record<string, string> = {};
    for (const sec of html.split('brand__inner__box__title__main">').slice(1)) {
      const title = text(sec.slice(0, sec.indexOf('<')));
      const floor = floorId(title);
      if (!floor) continue;
      const theme = title.replace(/^B?\d+F/i, '').trim();
      if (theme) themes[floor] = theme;
      for (const m of sec.matchAll(/class="c-tag__item">([^<]*)<\/p>[\s\S]*?class="c-news__content__title">([\s\S]*?)<\/h3>/g))
        shops.push({ floor, name: text(m[2]), source_category: text(m[1]) || null });
    }
    saveShops('focus-tainan', 'https://www.focusquare.com.tw/brand.php', shops, idx, { themes });
  },
} satisfies Site;
