// J-Mall 食尚廣場（WordPress）：/restaurent/ 的店家文章，文章類型 type-one＝1F、type-two＝2F，標題「01 店名」。
import { getText, text } from '../lib/http.ts';
import { saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const FLOOR: Record<string, string> = { one: '1F', two: '2F', three: '3F' };

export default {
  hosts: ['j-mall.tw'],
  async scrape(idx) {
    const html = await getText('https://j-mall.tw/restaurent/');
    const shops: FlatShop[] = [];
    for (const m of html.matchAll(/elementor-grid-item post-\d+ (\w+) type-\w+[\s\S]*?elementor-post__title">\s*<a[^>]*>([\s\S]*?)<\/a>/g)) {
      const floor = FLOOR[m[1]];
      const name = text(m[2]).replace(/^\d+\s*/, '');
      if (floor && name) shops.push({ floor, name, source_category: '餐飲' });
    }
    saveShops('jmall', 'https://j-mall.tw/restaurent/', shops, idx);
  },
} satisfies Site;
