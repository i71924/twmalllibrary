// 中友百貨：/api/floor-guide 一次給全部館棟（A、B、C 棟）各樓層櫃位（JSON）。
import { getText, decode } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

// 服務台、販賣機、貼膜機不是櫃位
const SKIP = /服務中心|服務台|販賣機|貼膜機/;
const URL = 'https://www.chungyo.com.tw/api/floor-guide';

export default {
  hosts: ['www.chungyo.com.tw'],
  async scrape(idx) {
    const data = JSON.parse(await getText(URL)) as { counters: Record<string, Record<string, { name: string }[]>> };
    const shops: FlatShop[] = [];
    const buildings: Record<string, string> = {};
    for (const [b, floors] of Object.entries(data.counters)) {
      buildings[b.toLowerCase()] = `${b} 棟`;
      for (const [f, list] of Object.entries(floors)) {
        const floor = floorId(f);
        if (!floor) continue;
        for (const c of list) {
          const name = decode(c.name ?? '').trim();
          if (name && !SKIP.test(name)) shops.push({ floor, name, building: b.toLowerCase() });
        }
      }
    }
    saveShops('chungyo', 'https://www.chungyo.com.tw/floor', shops, idx, { buildings });
  },
} satisfies Site;
