// DCC square 碧潭廣場（WordPress Elementor）：/brand-list/ 每個品牌是 <h3> 標題，後面介紹文字裡有「樓層資訊 : B1」。
// 樓層區塊的大標（「1F／都市美學」）也是 h3，但後面沒有樓層資訊，會被略過。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

export default {
  hosts: ['dccsquare.com.tw'],
  async scrape(idx) {
    const html = await getText('https://dccsquare.com.tw/brand-list/');
    const shops: FlatShop[] = [];
    const parts = html.split(/<h3 class="elementor-heading-title[^"]*">/).slice(1);
    for (const p of parts) {
      const name = text(p.slice(0, p.indexOf('</h3>')));
      const f = text(p).match(/樓層資訊\s*[:：]\s*([A-Z0-9]+)/i);
      const floor = f ? floorId(f[1]) : null;
      if (floor && name && !/[／/]/.test(name)) shops.push({ floor, name });
    }
    saveShops('dcc-square', 'https://dccsquare.com.tw/brand-list/', shops, idx);
  },
} satisfies Site;
