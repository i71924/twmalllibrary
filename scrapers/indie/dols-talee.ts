// 大樂購物中心（dols.com.tw）、大立百貨（talee.com.tw）是同一套網站：首頁就有全部品牌卡
// <div class="brand-card"> … <h5 class="card-title"><a>品牌</a></h5> … <div class="floor">B1F</div>。
// 大立有 A 館、B 館（大立精品），樓層寫成「A館 3F」這類格式時拆成兩棟。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

// 大樂 1F 的量販區把賣場部門也列成品牌卡（蔬果、水產、寵物用品…），不是櫃位
const DEPT = /^(蔬果|水產|畜產|熟食|冷凍冷藏|罐頭市雜|糖餅點心|飲料飲品|菸酒|禮品|衣著配件|家用生活五金|廚房用品餐具|清潔日用|寵物用品)$/;

async function scrapeOne(url: string, mallId: string, idx: Parameters<Site['scrape']>[0]) {
  const html = await getText(url);
  const shops: FlatShop[] = [];
  const bnames: Record<string, string> = {};
  for (const card of html.split('<div class="brand-card"').slice(1)) {
    const name = text(card.match(/class="card-title[^"]*">\s*<a[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? '');
    const raw = text(card.match(/<div class="floor">([\s\S]*?)<\/div>/)?.[1] ?? '');
    const b = raw.match(/([AB])\s*館/i)?.[1]?.toUpperCase();
    const floor = floorId(raw.replace(/[AB]\s*館/i, '').trim());
    if (!name || !floor || DEPT.test(name)) continue;
    if (b) bnames[b] = `${b} 館`;
    shops.push({ floor, name, building: b ?? undefined });
  }
  saveShops(mallId, url, shops, idx, Object.keys(bnames).length ? { buildings: bnames } : {});
}

export default {
  hosts: ['www.dols.com.tw', 'www.talee.com.tw'],
  async scrape(idx) {
    await scrapeOne('https://www.dols.com.tw/tw', 'dols', idx);
    await scrapeOne('https://www.talee.com.tw/tw', 'talee', idx);
  },
} satisfies Site;
