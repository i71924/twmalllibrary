// 網站地圖：列出所有公開頁面，給搜尋引擎用（robots.txt 有指向這裡）。
import type { APIRoute } from 'astro';
import { db, lastChecked } from '../lib/data';

export const GET: APIRoute = ({ site }) => {
  const { malls, brands, brandById, locationsByBrand, categories, conglomerates, companies } = db();
  const today = lastChecked();
  // 品牌頁的內容在櫃位新進或撤櫃時才會改變：lastmod 取該品牌（主品牌含子品牌）櫃位最近的 first_seen／closed_on
  const changed = new Map<string, string>();
  const bump = (id: string, d: string) => (d > (changed.get(id) ?? '') ? changed.set(id, d) : null);
  for (const m of malls)
    for (const b of m.buildings)
      for (const f of b.floors)
        for (const u of f.units) {
          const d = u.closed_on && u.closed_on > u.first_seen ? u.closed_on : u.first_seen;
          for (const id of u.brands) {
            bump(id, d);
            const parent = brandById.get(id)?.parent;
            if (parent) bump(parent, d);
          }
        }
  const pages: { path: string; lastmod?: string }[] = [
    // /brands/find/ 是導覽列「找品牌（進階篩選）」的頁面，保留
    ...['/', '/malls/', '/brands/', '/brands/find/', '/brands/changes/', '/categories/', '/map/', '/updates/', '/groups/', '/compare/', '/area/', '/about/', '/quality/', '/privacy/', '/subscribe/', '/corrections/'].map((path) => ({ path, lastmod: today })),
    ...malls.map((m) => ({ path: `/malls/${m.id}/`, lastmod: m.meta.last_checked })),
    // 沒有營業中櫃位的品牌頁仍存在，但不推給搜尋引擎
    ...brands.filter((b) => locationsByBrand.has(b.id)).map((b) => ({ path: `/brands/${b.id}/`, lastmod: changed.get(b.id) })),
    // 分類、集團、公司頁顯示全站統計，每次更新都可能變
    ...categories.flatMap((c) => [c.code, ...c.children.map((x) => x.code)]).map((code) => ({ path: `/categories/${code}/`, lastmod: today })),
    ...conglomerates.map((g) => ({ path: `/groups/${g.id}/`, lastmod: today })),
    ...companies.map((c) => ({ path: `/companies/${c.id}/`, lastmod: today })),
  ];
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    pages
      .map((p) => `<url><loc>${esc(new URL(encodeURI(p.path), site).href)}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ''}</url>`)
      .join('\n') +
    '\n</urlset>\n';
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
