// MLD 台鋁（高雄前鎮）：官網沒有店家清單頁，「全館各區營業時間及訂位資訊」公告（News/Detail/65，
// 2024-06-01 起適用）分【A區】【B區】【C區】逐行「・店名」列出營業中店家，這是官網最完整的清單。
// 官網各頁都沒寫樓層，樓層一律記 NA（顯示「樓層未標示」），不猜。服務中心、市集、置物櫃不是店家。
import { getText, text } from '../lib/http.ts';
import { saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://mld.com.tw/News/Detail/65';

export default {
  hosts: ['mld.com.tw', 'www.mld.com.tw'],
  async scrape(idx) {
    const t = text(await getText(URL));
    const shops: FlatShop[] = [];
    let area: string | null = null;
    for (const line of t.split('\n').map((x) => x.trim())) {
      const a = /^【\s*([ABC])區\s*】/.exec(line);
      if (a) area = a[1].toLowerCase();
      else if (/^【/.test(line)) area = null;
      const s = /^・\s*(.+)$/.exec(line);
      if (area && s) shops.push({ floor: 'NA', name: s[1].trim(), building: area });
    }
    saveShops('mld', URL, shops, idx, { buildings: { a: 'A區', b: 'B區', c: 'C區' }, labels: { NA: '樓層未標示' } });
  },
} satisfies Site;
