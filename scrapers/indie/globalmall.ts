// 環球購物中心（7 館）：/brand_list/<分店> 是該分店的品牌卡（每頁 60 筆、?page= 翻頁），
// 卡片列出這個品牌在各分店的位置「新北中和&nbsp; 1F時尚光廊」，只取本分店那一筆。
// 官網前面有 AWS WAF：請求太密會回 202＋challenge（不嘗試破解），所以每頁間隔 6 秒。
import { get, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const STORES: [number, string, string][] = [
  [1, 'globalmall-zhonghe', '新北中和'],
  [2, 'globalmall-pingtung', '屏東市'],
  [3, 'globalmall-a8', '桃園A8'],
  [4, 'globalmall-a9', '林口A9'],
  [6, 'globalmall-banqiao', '板橋車站'],
  [7, 'globalmall-zuoying', '新左營車站'],
  [8, 'globalmall-nangang', '南港車站'],
];

export default {
  hosts: ['www.twglobalmall.com'],
  async scrape(idx) {
    // GM=2,3 只跑指定分店；GM_GAP=毫秒 調整每頁間隔（被擋時放慢重跑，不破解 challenge）
    const only = process.env.GM?.split(',').map(Number);
    const gap = Number(process.env.GM_GAP ?? 6000);
    for (const [sn, mallId, label] of STORES) {
      if (only && !only.includes(sn)) continue;
      const shops: FlatShop[] = [];
      const themes: Record<string, string> = {};
      for (let page = 1; page < 30; page++) {
        const res = await get(`https://www.twglobalmall.com/brand_list/${sn}?page=${page}`, {}, gap);
        if (res.status === 202) throw new Error('官網回 AWS WAF challenge（請求太密被擋），稍後再跑');
        const html = await res.text();
        const cards = html.split('<div class="div_brand_card">').slice(1);
        if (!cards.length) break;
        for (const c of cards) {
          const name = text(c.match(/class="brand-name text-center">([\s\S]*?)<\/div>/)?.[1] ?? '');
          for (const li of c.matchAll(/data-sn="\d+">([\s\S]*?)<\/li>/g)) {
            // data-sn 只是卡片內的序號，用分店名稱判斷
            const t = text(li[1]);
            if (!t.startsWith(label)) continue;
            // 「1F時尚光廊」→ 樓層 1F、主題 時尚光廊；南港有「B1AF」這種夾層，併入 B1
            const loc = t.slice(label.length).trim();
            const f = floorId(loc);
            if (!f) continue;
            const theme = loc.replace(/^[A-Z]*\d+[A-Z]*F?/i, '').trim();
            if (theme && !themes[f]) themes[f] = theme;
            shops.push({ floor: f, name });
          }
        }
      }
      saveShops(mallId, `https://www.twglobalmall.com/brand_list/${sn}`, shops, idx, { themes });
    }
  },
} satisfies Site;
