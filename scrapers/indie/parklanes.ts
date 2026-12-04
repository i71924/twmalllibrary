// 金典綠園道商場：/guide/ 每層一個 <div class="floor_detail">，裡面是品牌連結（<span class="position_num">櫃號</span><span>品牌</span>），
// 樓層只寫在同區塊的平面圖檔名（…/B1.png）；檔名沒寫樓層的區塊，依前一區塊往上推一層。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

export default {
  hosts: ['parklanes.com.tw'],
  async scrape(idx) {
    const html = await getText('https://parklanes.com.tw/guide/');
    const shops: FlatShop[] = [];
    let prev: string | null = null;
    for (const blk of html.split('class="floor_detail"').slice(1)) {
      // 1F 的平面圖檔名沒寫樓層（「未命名設計-….jpg」），用上一層往上推一層
      let floor = floorId(blk.match(/\/((?:B\d|\d+F?))\.(?:png|jpg)/i)?.[1] ?? '');
      if (!floor && prev) floor = prev === 'B1' ? '1F' : /^B(\d+)/.test(prev) ? `B${+prev.slice(1) - 1}` : `${parseInt(prev) + 1}F`;
      if (!floor || !blk.includes('position_num')) continue;
      prev = floor;
      for (const m of blk.matchAll(/class="position_num">([^<]*)<\/span>\s*<span>([\s\S]*?)<\/span>/g))
        shops.push({ floor, name: text(m[2]), unit_no: m[1].trim() || null });
    }
    saveShops('parklanes', 'https://parklanes.com.tw/guide/', shops, idx);
  },
} satisfies Site;
