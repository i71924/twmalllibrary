// 台北 101 購物中心：官網前端用的 API（ws.taipei-101.com.tw）
//   shopping/search 列出全部購物品牌（name、floor、category），food/search 列出餐飲（title、floor、category）。
// 跨樓層（「3F,4F,5F」）取第一個；塔樓高層餐廳（35F、85F 以上）不屬於購物中心，略過。
import { getText, decode } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const API = 'https://ws.taipei-101.com.tw/api/v1';
type Item = { name?: string; title?: string; floor?: string; category?: string };

export default {
  hosts: ['www.taipei-101.com.tw'],
  async scrape(idx) {
    const shops: FlatShop[] = [];
    for (const kind of ['shopping', 'food']) {
      const list = JSON.parse(await getText(`${API}/${kind}/search?lang=tw`)) as Item[];
      for (const it of list) {
        const name = decode(it.name ?? it.title ?? '').trim();
        const floor = floorId((it.floor ?? '').split(/[,，]/)[0]);
        if (!name || !floor || /^\d+F$/.test(floor) && parseInt(floor) > 6) continue;
        shops.push({ floor, name, source_category: it.category ?? null });
      }
    }
    saveShops('taipei101', 'https://www.taipei-101.com.tw/tw/shopping', shops, idx);
  },
} satisfies Site;
