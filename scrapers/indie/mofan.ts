// 墨凡（高雄捷運／台鐵站體商場）：商場頁 mall-detail/<代碼>/ 的 storeContentList 每家一個 <h3 class="title">。
// - 高雄駅一番街：標題「北站B3│木棉花樂園」→ 北站／南站當館棟，後面是樓層。
// - 美麗島商場：全部在捷運美麗島站 B1（官網店家介紹寫「美麗島站 B1 墨凡美麗島商場」），標題只有店名。
// - 参DUO 商場：捷運三多商圈站 B1 站內廊道（2024-12-28 開幕），標題只有店名。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.mofan.co.com/mall-detail/';

async function titles(code: string) {
  // 只看店家清單（頁尾還有其他商場的連結也用 h3.title）
  const html = (await getText(`${BASE}${code}/`)).split('storeContentList')[1]?.split('</ul>')[0] ?? '';
  return [...html.matchAll(/<h3 class="title">([\s\S]*?)<\/h3>/g)].map((m) => text(m[1]).trim()).filter(Boolean);
}

/** 参DUO 商場（三多商圈站 B1）；單獨匯出，方便只更新這一館 */
export async function sanduo(idx: Parameters<Site['scrape']>[0]) {
  const sd: FlatShop[] = (await titles('KHSD2024')).map((name) => ({ floor: 'B1', name }));
  saveShops('mofan-sanduo', `${BASE}KHSD2024/`, sd, idx);
}

export default {
  hosts: ['www.mofan.co.com'],
  async scrape(idx) {
    // 高雄駅一番街
    const st: FlatShop[] = [];
    for (const t of await titles('KHHC2023')) {
      const m = t.match(/^(北站|南站)\s*(B?\d+F?)\s*[│|｜]\s*(.+)$/);
      const floor = m && floorId(m[2].endsWith('F') ? m[2] : `${m[2]}F`);
      if (m && floor) st.push({ floor, name: m[3], building: m[1] === '北站' ? 'north' : 'south' });
    }
    saveShops('mofan-kaohsiung-station', `${BASE}KHHC2023/`, st, idx, { buildings: { north: '北站', south: '南站' } });

    // 美麗島商場（B1）
    const fm: FlatShop[] = (await titles('KHMLT2021')).map((name) => ({ floor: 'B1', name }));
    saveShops('mofan-formosa', `${BASE}KHMLT2021/`, fm, idx);

    // 参DUO 商場（三多商圈站 B1）
    await sanduo(idx);
  },
} satisfies Site;
