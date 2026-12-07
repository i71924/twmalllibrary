// 日曜天地 OUTLET：/brand.php 選單依類別（女裝、男裝…餐飲）列出品牌連結 brand.php?brand=N，
// 樓層只寫在各品牌頁（「所在樓層 B1F」），所以逐頁抓。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.s-outlet.com.tw';

export default {
  hosts: ['www.s-outlet.com.tw'],
  async scrape(idx) {
    const list = await getText(`${BASE}/brand.php`);
    const menu = list.slice(list.indexOf('id="menu"'));
    const brands = new Map<string, { name: string; cat: string | null }>();
    for (const sec of menu.split(/<a class="toogle">/).slice(1)) {
      const cat = text(sec.slice(0, sec.indexOf('<span')));
      for (const m of sec.matchAll(/href="brand\.php\?brand=(\d+)">([\s\S]*?)<\/a>/g))
        if (!brands.has(m[1])) brands.set(m[1], { name: text(m[2]), cat: cat || null });
    }
    if (!brands.size) throw new Error('品牌清單是空的（網頁結構可能改了）');
    const shops: FlatShop[] = [];
    for (const [id, b] of brands) {
      const html = await getText(`${BASE}/brand.php?brand=${id}`);
      const fl = html.match(/所在樓層(?:&ensp;|\s)*([^<]+)/);
      const floor = fl ? floorId(text(fl[1])) : null;
      if (!floor) {
        console.log(`  （${b.name} 沒寫樓層，略過）`);
        continue;
      }
      shops.push({ floor, name: b.name, source_category: b.cat });
    }
    saveShops('s-outlet', `${BASE}/brand.php`, shops, idx);
  },
} satisfies Site;
