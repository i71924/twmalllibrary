// 無障礙自動檢查（P2-16）：用 Playwright 打開本機預覽的主要頁面，檢查常見的 WCAG 2.1 AA 問題。
// 用法：先 `npm run build && npm run preview`，再 `npx tsx scripts/a11y-check.ts [網址]`（預設 http://localhost:4321）。
// 檢查項目（重大＝會擋住使用者，次要＝體驗差）：
//   重大：圖片沒有替代文字、按鈕／連結沒有名稱、輸入框沒有標籤、id 重複、文字對比不足（一般字 < 4.5、大字 < 3）
//   次要：標題層級跳級、點擊目標小於 24×24（行內文字連結除外）
// 有重大問題時以錯誤結束。
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://localhost:4321';
const PAGES = [
  '/',
  '/malls/',
  '/malls/skm-taipei-xinyi/',
  '/brands/',
  '/brands/nike/',
  '/brands/levis/', // 有台灣經營公司區塊
  '/companies/%E9%BB%9B%E5%AE%89%E8%8A%AC%E5%9C%8B%E9%9A%9B/', // 品牌經營公司頁（黛安芬國際）
  '/brands/find/',
  '/categories/',
  '/categories/fashion.luxury/',
  '/compare/?a=skm-taipei-xinyi&b=breeze-xinyi',
  '/map/',
  '/area/?lat=25.03699&lng=121.56589&r=1',
  '/updates/',
  '/groups/',
  '/groups/loreal/', // 品牌集團（沒有商場）
  '/saved/',
  '/subscribe/',
  '/about/',
  '/privacy/',
  '/quality/',
];

type Issue = { level: '重大' | '次要'; rule: string; where: string };

// 在頁面裡執行的檢查（不能用外部變數）
function audit(): Issue[] {
  const out: Issue[] = [];
  const desc = (el: Element) => {
    const t = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    return `<${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}> ${t || (el.getAttribute('placeholder') ?? el.getAttribute('href') ?? '')}`;
  };
  const visible = (el: Element) => {
    const r = (el as HTMLElement).getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('[hidden],[aria-hidden="true"]');
  };
  const name = (el: Element) =>
    (el.getAttribute('aria-label') ?? '').trim() ||
    (el.getAttribute('aria-labelledby') ? document.getElementById(el.getAttribute('aria-labelledby')!)?.textContent?.trim() : '') ||
    (el.textContent ?? '').trim() ||
    (el.getAttribute('title') ?? '').trim() ||
    [...el.querySelectorAll('img[alt]')].map((i) => i.getAttribute('alt')).join('').trim();

  for (const img of document.querySelectorAll('img')) if (!img.hasAttribute('alt') && visible(img)) out.push({ level: '重大', rule: '圖片沒有替代文字', where: desc(img) });
  for (const el of document.querySelectorAll('a[href], button, [role=button], summary'))
    if (visible(el) && !name(el)) out.push({ level: '重大', rule: '按鈕或連結沒有名稱', where: el.outerHTML.slice(0, 80) });
  for (const el of document.querySelectorAll('input:not([type=hidden]), select, textarea')) {
    if (!visible(el)) continue;
    const id = el.id;
    const labelled = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.closest('label') || (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) || el.getAttribute('title');
    if (!labelled) out.push({ level: '重大', rule: '輸入框沒有標籤（只有 placeholder 不算）', where: desc(el) });
  }
  const ids = new Map<string, number>();
  for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
  for (const [id, n] of ids) if (n > 1) out.push({ level: '重大', rule: 'id 重複', where: `#${id} ×${n}` });

  // 標題層級
  let last = 0;
  for (const h of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    if (!visible(h)) continue;
    const lv = Number(h.tagName[1]);
    if (last && lv > last + 1) out.push({ level: '次要', rule: `標題跳級 h${last}→h${lv}`, where: desc(h) });
    last = lv;
  }

  // 對比：每個有文字的元素，往上找第一個不透明背景
  // 任何 CSS 顏色（rgb、oklab、oklch…）都交給畫布換成 RGBA
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const rgb = (s: string) => {
    cv.clearRect(0, 0, 1, 1);
    cv.fillStyle = '#000';
    cv.fillStyle = s;
    cv.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = cv.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const lum = ([r, g, b]: number[]) => {
    const f = (x: number) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = (el: Element | null): number[] | null => {
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== 'none') return null; // 圖片、漸層背景無法自動判斷，改用人工檢查
      const c = rgb(s.backgroundColor);
      if (c.length >= 3 && (c[3] ?? 1) > 0.9) return c;
    }
    return [255, 255, 255];
  };
  const seen = new Set<string>();
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || el.closest('.leaflet-container, svg') || (el as HTMLButtonElement).disabled) continue; // 停用的按鈕不需達對比
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
    const ph = (el as HTMLInputElement).placeholder && !(el as HTMLInputElement).value;
    if (!own && !ph) continue;
    const s = getComputedStyle(el);
    const bg = bgOf(el);
    if (!bg) continue;
    const check = (color: string, what: string) => {
      const fg = rgb(color);
      if ((fg[3] ?? 1) < 1) for (let i = 0; i < 3; i++) fg[i] = fg[i] * fg[3] + bg[i] * (1 - fg[3]);
      const a = lum(fg), b = lum(bg);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const size = parseFloat(s.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
      const need = large ? 3 : 4.5;
      const key = `${color}|${s.backgroundColor}|${what}`;
      if (ratio < need && !seen.has(key)) {
        seen.add(key);
        out.push({ level: '重大', rule: `${what}對比不足 ${ratio.toFixed(2)}（需 ${need}）`, where: desc(el) });
      }
    };
    if (own) check(s.color, '文字');
    if (ph) check(getComputedStyle(el, '::placeholder').color, '提示文字');
  }

  // 點擊目標：24×24（行內文字連結、地圖內除外）
  for (const el of document.querySelectorAll('a[href], button, input[type=checkbox], input[type=radio], select, summary')) {
    if (!visible(el) || el.closest('.leaflet-container')) continue;
    const r = el.getBoundingClientRect();
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.parentElement && (el.parentElement.textContent ?? '').trim().length > (el.textContent ?? '').trim().length + 2;
    if (!inline && (r.width < 24 || r.height < 24)) out.push({ level: '次要', rule: `點擊目標太小 ${Math.round(r.width)}×${Math.round(r.height)}`, where: desc(el) });
  }
  return out;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
// tsx（esbuild keepNames）會在傳進瀏覽器的函式裡呼叫 __name，先在頁面上補一個
await ctx.addInitScript('window.__name = (f) => f');
const page = await ctx.newPage();
let major = 0;
const summary: Record<string, number> = {};
for (const p of PAGES) {
  await page.goto(BASE + p, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const issues = await page.evaluate(audit);
  const m = issues.filter((i) => i.level === '重大');
  major += m.length;
  for (const i of issues) {
    const k = `${i.level}｜${i.rule.replace(/[\d.]+/g, 'n')}`;
    summary[k] = (summary[k] ?? 0) + 1;
  }
  console.log(`\n${p}：重大 ${m.length}、次要 ${issues.length - m.length}`);
  for (const i of issues.slice(0, Number(process.env.SHOW ?? 8))) console.log(`  [${i.level}] ${i.rule}　${i.where}`);
}
await browser.close();
console.log('\n=== 彙總 ===');
for (const [k, n] of Object.entries(summary).sort((a, b) => b[1] - a[1])) console.log(`  ${k}：${n}`);
console.log(major ? `\n❌ 重大問題 ${major} 項` : '\n✅ 沒有重大問題');
process.exit(major ? 1 : 0);
