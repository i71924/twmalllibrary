// 網站地圖：列出所有公開頁面，給搜尋引擎用（robots.txt 有指向這裡）。
import type { APIRoute } from 'astro';
import { db, lastChecked } from '../lib/data';

export const GET: APIRoute = ({ site }) => {
  const { malls, brands, locationsByBrand, categories, conglomerates, companies } = db();
  const today = lastChecked();
  const pages: { path: string; lastmod?: string }[] = [
    ...['/', '/malls/', '/brands/', '/categories/', '/map/', '/updates/', '/groups/', '/compare/', '/about/', '/area/', '/brands/find/', '/quality/', '/privacy/', '/subscribe/', '/corrections/'].map((path) => ({ path, lastmod: today })),
    ...malls.map((m) => ({ path: `/malls/${m.id}/`, lastmod: m.meta.last_checked })),
    // 沒有營業中櫃位的品牌頁仍存在，但不推給搜尋引擎
    ...brands.filter((b) => locationsByBrand.has(b.id)).map((b) => ({ path: `/brands/${b.id}/` })),
    ...categories.flatMap((c) => [c.code, ...c.children.map((x) => x.code)]).map((code) => ({ path: `/categories/${code}/` })),
    ...conglomerates.map((g) => ({ path: `/groups/${g.id}/` })),
    ...companies.map((c) => ({ path: `/companies/${c.id}/` })),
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
