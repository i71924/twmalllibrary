// 裕隆城：/brand 是 Nuxt 頁面，全部店家（TenantName、TenantFloor、BrandTypeName）在 window.__NUXT__ 裡，
// 但被壓縮成變數參照，所以用瀏覽器開頁後直接讀解開後的物件。
import { openPage, visit } from '../lib/browser.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const SKIP = /^(服務中心|服務台)$/; // 商場服務設施不是櫃位
const URL = 'https://www.yuloncity.com.tw/brand';
type Tenant = { name: string; floor: string; cat: string | null; publish: boolean };

export default {
  hosts: ['www.yuloncity.com.tw'],
  browser: true,
  async scrape(idx) {
    const page = await openPage();
    await visit(page, URL, 'a[href^="/brand/"]');
    const tenants: Tenant[] = await page.evaluate(() => {
      const out: Tenant[] = [];
      const seen = new Set<object>();
      const walk = (o: any) => {
        if (!o || typeof o !== 'object' || seen.has(o)) return;
        seen.add(o);
        if (typeof o.TenantName === 'string')
          out.push({ name: o.TenantName, floor: String(o.TenantFloor ?? ''), cat: o.BrandTypeName ?? null, publish: o.IsPublish !== false });
        for (const v of Object.values(o)) walk(v);
      };
      walk((window as any).__NUXT__);
      return out;
    });
    await page.context().close();
    const shops: FlatShop[] = [];
    for (const t of tenants) {
      const floor = floorId(t.floor);
      if (floor && t.publish && t.name.trim() && !SKIP.test(t.name.trim())) shops.push({ floor, name: t.name.trim(), source_category: t.cat });
    }
    saveShops('yuloncity', URL, shops, idx);
  },
} satisfies Site;
