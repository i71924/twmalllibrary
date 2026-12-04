// 太平洋百貨豐原店：floor.php 列出全部品牌（樓層篩選是 JS，網址參數無效），
// 樓層只寫在各品牌明細頁 floor_d.php 的「櫃點：1F-國際化妝品」。
import { getText, decode, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.pacific-mall.com.tw';

export default {
  hosts: ['www.pacific-mall.com.tw'],
  async scrape(idx) {
    const list = await getText(`${BASE}/floor.php`);
    const links = new Map<string, string>();
    for (const m of list.matchAll(/href="(floor_d\.php\?[^"]+)"[^>]*>\s*<span class="cover">([^<]*)</g))
      links.set(decode(m[1]), decode(m[2]).trim());
    const shops: FlatShop[] = [];
    for (const [href, name] of links) {
      const detail = text(await getText(`${BASE}/${href}`));
      const m = detail.match(/櫃點：\s*([^\s-－]+)\s*[-－]?\s*(\S*)/);
      const floor = floorId(m?.[1] ?? '');
      if (floor && name) shops.push({ floor, name, source_category: m?.[2] || null });
    }
    saveShops('pacific-fengyuan', `${BASE}/floor.php`, shops, idx);
  },
} satisfies Site;
