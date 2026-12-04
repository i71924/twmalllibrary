// 宏匯廣場：floorMap 頁由前端 POST MSWebapi/api/trans {"TransType":"FloorMap"} 取得資料，
// 直接打 API 會回空資料，所以用瀏覽器開頁並攔截這個回應：
// floorMapDtlList（樓層 id → 櫃位 cid）＋ floorCounterList（cid → 店名、分類）。
import { openPage, visit } from '../lib/browser.ts';
import { decode } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const URL = 'https://www.honhui.com.tw/floorMap';
type Data = {
  floorMapList: { type: string; id: string; name: string }[];
  floorMapDtlList: { type: string; id: string; cid: string }[];
  floorCounterList: { cid: string; title: string; counterClassName?: string }[];
};

export default {
  hosts: ['www.honhui.com.tw'],
  browser: true,
  async scrape(idx) {
    const page = await openPage();
    const res = page.waitForResponse((r) => !!r.request().postData()?.includes('"FloorMap"'), { timeout: 60_000 });
    await visit(page, URL);
    const data = (await (await res).json()) as Data;
    await page.context().close();
    const counters = new Map(data.floorCounterList.map((c) => [c.cid, c]));
    const themes: Record<string, string> = {};
    for (const f of data.floorMapList) if (f.type === '0' && floorId(f.id)) themes[floorId(f.id)!] = f.name;
    const shops: FlatShop[] = [];
    for (const d of data.floorMapDtlList) {
      if (d.type !== '0') continue;
      const floor = floorId(d.id);
      const c = counters.get(d.cid);
      const name = decode(c?.title ?? '').trim();
      if (floor && name) shops.push({ floor, name, source_category: c?.counterClassName?.split('、').slice(1).join('、') || null });
    }
    saveShops('honhui', URL, shops, idx, { themes });
  },
} satisfies Site;
