// 新天堂樂園（花蓮）：「樓層介紹」頁每層一個 <h3>「1F 購物廣場」，下面 <li> 裡 <strong> 是品牌名。
// 同一個 <li> 寫「暫停營業／暫不開放」的略過；「威秀影城售票口」只是 3F 售票處（影城在 4F），略過。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://newparadiso.com.tw/%e6%a8%93%e5%b1%a4%e4%bb%8b%e7%b4%b9/';

export default {
  hosts: ['newparadiso.com.tw'],
  async scrape(idx) {
    const html = await getText(URL);
    const shops: FlatShop[] = [];
    const themes: Record<string, string> = {};
    for (const sec of html.split('<h3>').slice(1)) {
      const head = text(sec.split('</h3>')[0]);
      const fm = head.match(/^(B?\d+F)\s*([^\s🛍️🎮🎬]*)/u);
      const floor = fm && floorId(fm[1]);
      if (!floor) continue;
      if (fm[2]) themes[floor] = fm[2];
      const list = sec.split(/<\/ul>/)[0];
      for (const li of list.matchAll(/<li>([\s\S]*?)<\/li>/g)) {
        if (/暫停營業|暫不開放/.test(text(li[1]))) continue;
        for (const s of li[1].matchAll(/<strong>([\s\S]*?)<\/strong>/g)) {
          const name = text(s[1]).replace(/[，,。]/g, '').trim();
          if (!name || /售票口/.test(name)) continue;
          shops.push({ floor, name });
        }
      }
    }
    saveShops('newparadiso', URL, shops, idx, { themes });
  },
} satisfies Site;
