// SEO 檢查（P2-15），接在 npm run build 最後：
// 1. sitemap.xml 每個網址在 dist 都有頁面（沒有死連結），lastmod 格式正確
// 2. 每個 HTML 頁都有標題、描述、canonical、og:title／description／image，且分享圖檔案存在
// 3. 結構化資料（JSON-LD）能解析；清單的 numberOfItems＝列出的數量、每個連結都有頁面；商場名稱＝頁面標題
import fs from 'node:fs';
import path from 'node:path';

const DIST = path.resolve('dist');
const SITE = 'https://twmalllibrary.i71924.workers.dev';
const errors: string[] = [];
const err = (s: string) => errors.length < 50 && errors.push(s);
const fileOf = (u: string) => {
  const p = decodeURIComponent(new URL(u, SITE).pathname);
  return path.join(DIST, p.endsWith('/') ? p + 'index.html' : p);
};
const exists = (u: string) => fs.existsSync(fileOf(u));

// 1. sitemap
const sm = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
const urls = [...sm.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g)];
let noLastmod = 0;
for (const [, loc, lastmod] of urls) {
  const u = loc.replace(/&amp;/g, '&');
  if (!u.startsWith(SITE)) err(`sitemap 網址不是本站：${u}`);
  if (!exists(u)) err(`sitemap 死連結：${u}`);
  if (!lastmod) noLastmod++;
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(lastmod)) err(`sitemap lastmod 格式錯：${u} ${lastmod}`);
}

// 2、3. 逐頁
const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.html') ? [path.join(d, e.name)] : []));
const meta = (html: string, attr: string, key: string) => html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`))?.[1];
let pages = 0, lds = 0;
for (const f of walk(DIST)) {
  const rel = '/' + path.relative(DIST, f).replace(/index\.html$/, '');
  if (rel === '/404.html') continue;
  pages++;
  const html = fs.readFileSync(f, 'utf8');
  if (!/<title>[^<]+<\/title>/.test(html)) err(`${rel} 沒有 <title>`);
  if (!meta(html, 'name', 'description')) err(`${rel} 沒有描述`);
  if (!/<link rel="canonical" href="[^"]+"/.test(html)) err(`${rel} 沒有 canonical`);
  for (const k of ['og:title', 'og:description', 'og:image']) if (!meta(html, 'property', k)) err(`${rel} 沒有 ${k}`);
  const img = meta(html, 'property', 'og:image');
  if (img && !exists(img)) err(`${rel} 分享圖不存在：${img}`);
  for (const [, j] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    lds++;
    let data: Record<string, any>[];
    try {
      data = [JSON.parse(j)].flat();
    } catch {
      err(`${rel} JSON-LD 無法解析`);
      continue;
    }
    for (const d of data) {
      if (d['@type'] === 'ItemList') {
        if (d.numberOfItems !== d.itemListElement.length) err(`${rel} 清單數量不一致：${d.numberOfItems}≠${d.itemListElement.length}`);
        for (const x of d.itemListElement) if (!exists(x.url)) err(`${rel} 清單連結不存在：${x.url}`);
      }
      if (d['@type'] === 'BreadcrumbList') for (const x of d.itemListElement) if (!exists(x.item)) err(`${rel} 麵包屑連結不存在：${x.item}`);
      if (d['@type'] === 'ShoppingCenter') {
        const h1 = html.match(/<h1[^>]*>([^<]+)<\/h1>/)?.[1];
        const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
        if (h1 !== esc(d.name) && h1 !== d.name) err(`${rel} 結構化資料名稱和頁面標題不同：${d.name}／${h1}`);
      }
    }
  }
}
console.log(`SEO 檢查：sitemap ${urls.length} 個網址（${noLastmod} 個沒有 lastmod）、${pages} 頁、${lds} 段結構化資料`);
if (errors.length) {
  console.error('❌ SEO 檢查失敗：\n  ' + errors.join('\n  '));
  process.exit(1);
}
console.log('✅ SEO 檢查通過');
