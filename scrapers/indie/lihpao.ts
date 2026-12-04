// 麗寶 OUTLET MALL：/Brand/Floor 一頁列出全部品牌卡（<a href="/Brand/Details/N" title="品牌">），
// 卡片下方 item-location 有「1F」「B區」「櫃點：1222-d」。A、B 區是同一棟的不同區塊，櫃點當櫃號。
import { getText, decode, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

export default {
  hosts: ['www.lihpaooutlet.com.tw'],
  async scrape(idx) {
    const html = await getText('https://www.lihpaooutlet.com.tw/Brand/Floor');
    const shops: FlatShop[] = [];
    for (const blk of html.split('<a href="/Brand/Details/').slice(1)) {
      const name = decode(blk.match(/title="([^"]*)"/)?.[1] ?? '');
      const loc = blk.match(/class="item-location">([\s\S]*?)<\/div>/)?.[1] ?? '';
      const spans = [...loc.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((m) => text(m[1]));
      const floor = floorId(spans[0] ?? '');
      const unit = spans.find((s) => s.startsWith('櫃點'))?.replace(/^櫃點[:：]\s*/, '') ?? null;
      if (floor && name) shops.push({ floor, name, unit_no: unit });
    }
    saveShops('lihpao-outlet', 'https://www.lihpaooutlet.com.tw/Brand/Floor', shops, idx);
  },
} satisfies Site;
