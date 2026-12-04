// 統領廣場：品牌依 FASHION／LIFE STYLE／CAFE & RESTAURANT 三類列在 Brand/brandLife（可能分頁），
// 樓層只寫在各品牌明細頁 Brand/brandPony 的「所在樓層」。
import { getText, decode, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.tonlin.com.tw';

export default {
  hosts: ['www.tonlin.com.tw'],
  async scrape(idx) {
    const home = await getText(`${BASE}/`);
    const cats = new Map<string, string>();
    for (const m of home.matchAll(/Brand\/brandLife\?id=([0-9A-F]+)&(?:amp;)?name=([^&"]+)/g)) cats.set(m[1], decode(decodeURIComponent(m[2].replace(/\+/g, ' '))));
    const brands = new Map<string, { name: string; cat: string }>();
    for (const [cid, cat] of cats) {
      for (let page = 1; page <= 20; page++) {
        const html = await getText(`${BASE}/Brand/brandLife?id=${cid}&name=${encodeURIComponent(cat)}&pagenum=${page}`);
        let added = 0;
        for (const m of html.matchAll(/href="\/Brand\/brandPony\?id=([0-9A-F]+)[^"]*"[^>]*>([^<]+)</g)) {
          const key = `${m[1]}|${cid}`;
          if (!brands.has(key) && m[2].trim()) { brands.set(key, { name: decode(m[2]).trim(), cat }); added++; }
        }
        if (!added) break;
      }
    }
    const shops: FlatShop[] = [];
    for (const [key, b] of brands) {
      const [id, cid] = key.split('|');
      const detail = text(await getText(`${BASE}/Brand/brandPony?id=${id}&name=${encodeURIComponent(b.cat)}&category_id=${cid}`));
      const floor = floorId(detail.match(/所在樓層\s*(\S+)/)?.[1] ?? '');
      if (floor) shops.push({ floor, name: b.name, source_category: b.cat });
    }
    saveShops('tonlin', `${BASE}/`, shops, idx);
  },
} satisfies Site;
