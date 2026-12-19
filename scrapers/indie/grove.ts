// 林班道商圈（南投水里車埕）：Google 協作平台網站，「美食」「購物」兩頁每家以「📍」開頭：
// 中文店名、英文名、（區域）、介紹。戶外街區沒有樓層，依區域（池畔區、車站區、小學區）分館，樓層記 NA。
// 「育樂」頁多是展覽與體驗工廠展示廊，不列入；兩頁重複的店（賀茶舍）只記一次。
import { getText, text } from '../lib/http.ts';
import { saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.grove.com.tw/%E5%BA%97%E9%8B%AA%E8%B3%87%E8%A8%8A-%E7%87%9F%E6%A5%AD%E6%99%82%E9%96%93/';
const PAGES = ['Dining', 'Shopping'];
const AREA: Record<string, string> = { 池畔區: 'pond', 車站區: 'station', 小學區: 'school' };

export default {
  hosts: ['www.grove.com.tw'],
  async scrape(idx) {
    const shops: FlatShop[] = [];
    const seen = new Set<string>();
    for (const p of PAGES) {
      const t = text((await getText(BASE + p)).replace(/<(script|style)[\s\S]*?<\/\1>/g, ''));
      for (const block of t.split('📍').slice(1)) {
        const lines = block.split('\n').map((x) => x.trim()).filter(Boolean);
        const name = lines[0];
        if (!name || seen.has(name)) continue;
        seen.add(name);
        const area = /[（(]\s*(池畔區|車站區|小學區)/.exec(lines.slice(1, 4).join(' '))?.[1];
        shops.push({ floor: 'NA', name, building: area ? AREA[area] : 'other' });
      }
    }
    saveShops('grove', BASE + PAGES[0], shops, idx, {
      buildings: { pond: '池畔區', station: '車站區', school: '小學區', other: '未標示區域' },
      labels: { NA: '樓層未標示' },
    });
  },
} satisfies Site;
