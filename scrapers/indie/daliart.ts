// 台中軟體園區藝術廣場 DALIART PLAZA（台中大里）：官網「進駐商家」頁一頁列完，
// 每張卡片 <h5 class="StoreName">店名</h5> … <div class="postion_text">A棟 1F</div>。
// 位置有「A棟 1F」「B棟1F」「B2」「B2F美食街」：有寫棟別的分 A／B／C 棟，只寫 B2 的放「地下樓層」。
// 園區主體「異想新樂園」是自營樂園，不在清單裡。
import { decode, getText } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://daliartplaza.com.tw/daliart/FoodCourt';
const BUILDINGS: Record<string, string> = { a: 'A棟', b: 'B棟', c: 'C棟', base: '地下樓層' };

export default {
  hosts: ['www.daliartplaza.com.tw', 'daliartplaza.com.tw'],
  async scrape(idx) {
    const html = await getText(URL);
    const shops: FlatShop[] = [];
    for (const m of html.matchAll(/<h5 class="StoreName">([\s\S]*?)<\/h5>[\s\S]*?<div class="postion_text">([\s\S]*?)<\/div>/g)) {
      const name = decode(m[1]).replace(/\s+/g, ' ').trim();
      const pos = decode(m[2]).replace(/\s+/g, '');
      const b = /^([ABC])棟/.exec(pos)?.[1];
      const floor = floorId(pos.replace(/^[ABC]棟/, ''));
      if (!name || !floor) continue;
      shops.push({ floor, name, building: b ? b.toLowerCase() : 'base', source_category: /美食街/.test(pos) ? '美食街' : null });
    }
    shops.sort((x, y) => Object.keys(BUILDINGS).indexOf(x.building!) - Object.keys(BUILDINGS).indexOf(y.building!));
    saveShops('daliart', URL, shops, idx, { buildings: BUILDINGS });
  },
} satisfies Site;
