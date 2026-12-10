// 昕境廣場（新北林口）：floor.aspx?cid=<分店>&fid=<樓層>，樓層選單 div.oneFloor，品牌 div.oneBrand（「01」序號後是店名）。
// 官網另有青埔店，本站目前只收林口店（第一個分店，cid 從頁面選單取）。
// 「活動場地」是商場自營空間；「國賓影城-售票處」只是售票櫃台（影城另列），都略過。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const BASE = 'https://www.shine-square.com.tw/';
const SKIP = /^活動場地$|售票處|調整中|招商中/;

export default {
  hosts: ['www.shine-square.com.tw'],
  async scrape(idx) {
    const top = await getText(`${BASE}floor.aspx`);
    // 分店選單：<a href="floor.aspx?cid=..."><div class="oneSelect ...">林口店</div></a>
    const cid = [...top.matchAll(/href="floor\.aspx\?cid=([\w-]+)">\s*<div class="oneSelect[^"]*">\s*([^<]+?)\s*</g)].find((m) => m[2] === '林口店')?.[1];
    if (!cid) throw new Error('找不到林口店的分店代碼');
    const first = await getText(`${BASE}floor.aspx?cid=${cid}`);
    const floors = [...first.matchAll(/href="floor\.aspx\?cid=[\w-]+&(?:amp;)?fid=([\w-]+)">\s*<div class="oneFloor[^"]*">\s*([^<]+?)\s*</g)];
    const shops: FlatShop[] = [];
    for (const [, fid, label] of floors) {
      const floor = floorId(label);
      if (!floor) continue;
      const html = await getText(`${BASE}floor.aspx?cid=${cid}&fid=${fid}`);
      for (const m of html.matchAll(/<div class="oneBrand">\s*<div class="serial">\d+<\/div>([\s\S]*?)<\/div>/g)) {
        const name = text(m[1]);
        if (name && !SKIP.test(name)) shops.push({ floor, name });
      }
    }
    saveShops('shine-square', `${BASE}floor.aspx?cid=${cid}`, shops, idx);
  },
} satisfies Site;
