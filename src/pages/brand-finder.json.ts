// 找品牌（進階篩選）用的資料：每個有營業中櫃位的品牌，含業種、據點數、有店的縣市與商場類型。
// 縣市與類型存成索引，檔案比較小。找品牌頁按篩選時才載入。
import type { APIRoute } from 'astro';
import { CITY_ORDER, MALL_TYPE, db, lastChecked } from '../lib/data';

export const GET: APIRoute = () => {
  const { brands, locationsByBrand } = db();
  const types = Object.keys(MALL_TYPE);
  const rows = brands
    .map((b) => {
      const locs = (locationsByBrand.get(b.id) ?? []).filter((l) => l.mall.status !== 'closed');
      const malls = new Set(locs.map((l) => l.mall.id));
      if (!malls.size) return null;
      const cities = [...new Set(locs.map((l) => CITY_ORDER.indexOf(l.mall.city)))].sort((x, y) => x - y);
      const ts = [...new Set(locs.map((l) => types.indexOf(l.mall.type)))].sort((x, y) => x - y);
      return [b.id, b.name, b.category ?? '', malls.size, cities, ts];
    })
    .filter(Boolean);
  return new Response(JSON.stringify({ asOf: lastChecked(), cities: CITY_ORDER, types: types.map((t) => MALL_TYPE[t as keyof typeof MALL_TYPE]), brands: rows }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
