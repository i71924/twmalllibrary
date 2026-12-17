// Cloudflare Worker：只處理 /api/*（wrangler.jsonc 的 run_worker_first），其他網址都直接由靜態資產回應。
// POST /api/report：使用者回報資料錯誤 → 在私有 repo 開一則 issue（標籤 report），每週更新時一起處理。
// 需要的設定（Cloudflare 後台 → Worker → 設定 → 變數和密鑰）：
//   GITHUB_TOKEN：只限 i71924/twmalllibrary-data、只有 Issues 讀寫權限的 fine-grained token（加密）
// 沒設定 token 時回 503，前端會顯示「回報功能設定中」。

import { compareMeta, type Names } from './compare-meta';

interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  GITHUB_TOKEN?: string;
}

const REPO = 'i71924/twmalllibrary-data';
const TYPES: Record<string, string> = {
  closed: '店已經撤櫃／不在了',
  floor: '樓層或位置不對',
  missing: '缺少店家',
  category: '業種分類不對',
  duplicate: '重複或名稱錯誤',
  mall: '商場資料有誤（地址、時間、電話…）',
  other: '其他／合作洽詢',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
const clip = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
// 避免 issue 內文被當成 Markdown 連結、提及或標題
const safe = (s: string) => s.replace(/[@#<>\[\]`]/g, (c) => `\\${c}`);

async function report(req: Request, env: Env) {
  if (!env.GITHUB_TOKEN) return json({ ok: false, error: 'not_configured' }, 503);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: 'bad_request' }, 400);
  }
  // 防機器人：隱藏欄位有填、或開頁不到 3 秒就送出，直接當成功丟掉
  if (clip(body.website, 10) || Number(body.elapsed) < 3000) return json({ ok: true });
  const type = clip(body.type, 20);
  if (!TYPES[type]) return json({ ok: false, error: 'bad_type' }, 400);
  const page = clip(body.page, 200);
  if (page && !page.startsWith('/')) return json({ ok: false, error: 'bad_page' }, 400);
  const target = clip(body.target, 100);
  const message = clip(body.message, 1000);
  const contact = clip(body.contact, 100);

  const title = `[回報] ${TYPES[type]}${target ? `：${target}` : ''}`.slice(0, 120);
  const lines = [
    `**類型**：${TYPES[type]}`,
    target && `**對象**：${safe(target)}`,
    page && `**頁面**：https://twmalllibrary.i71924.workers.dev${encodeURI(decodeURI(page))}`,
    '',
    message ? safe(message) : '（沒有補充說明）',
    '',
    contact && `**聯絡方式**（不公開）：${safe(contact)}`,
    '',
    '---',
    '由網站「回報錯誤」表單送出。',
  ].filter((x): x is string => typeof x === 'string' && x !== '');
  const r = await fetch(`https://api.github.com/repos/${REPO}/issues`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'twmalllibrary-report',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title, body: lines.join('\n\n'), labels: ['report'] }),
  });
  if (!r.ok) {
    // 只回傳 GitHub 的狀態碼與錯誤訊息（不含金鑰），方便判斷是權限、repo 範圍還是標籤的問題
    const detail = clip(((await r.json().catch(() => ({}))) as { message?: string }).message, 200);
    console.error('GitHub issue 建立失敗', r.status, detail);
    return json({ ok: false, error: 'upstream', status: r.status, detail }, 502);
  }
  return json({ ok: true });
}

// 比較頁：靜態頁的分享預覽是通用的「商場比較」；網址帶商場時，把預覽換成「A vs B」與 A 的插畫。
// 只改 <head> 的標題與 meta，頁面內容不動；任何錯誤都回原本的靜態頁。
async function compare(req: Request, url: URL, env: Env) {
  const page = await env.ASSETS.fetch(req);
  try {
    if (!page.ok || !(page.headers.get('Content-Type') ?? '').includes('text/html')) return page;
    const r = await env.ASSETS.fetch(new Request(new URL('/compare-names.json', url)));
    if (!r.ok) return page;
    const meta = compareMeta(url.searchParams, (await r.json()) as Names);
    if (!meta) return page;
    const img = new URL(meta.image, url).href;
    // HTMLRewriter 的元素只用到這兩個方法（不用 DOM 的 Element 型別）
    type El = { setAttribute(n: string, v: string): void; setInnerContent(v: string): void };
    const content = (v: string) => ({ element: (e: El) => e.setAttribute('content', v) });
    // @ts-ignore HTMLRewriter 是 Cloudflare Workers 的內建物件（本機的型別定義沒有）
    return new HTMLRewriter()
      .on('title', { element: (e: El) => e.setInnerContent(meta.title) })
      .on('meta[property="og:title"]', content(meta.title))
      .on('meta[name="twitter:title"]', content(meta.title))
      .on('meta[name="description"]', content(meta.description))
      .on('meta[property="og:description"]', content(meta.description))
      .on('meta[name="twitter:description"]', content(meta.description))
      .on('meta[property="og:image"]', content(img))
      .on('meta[name="twitter:image"]', content(img))
      .on('meta[property="og:url"]', content(url.href))
      .transform(page);
  } catch {
    return page;
  }
}

export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/report') {
      if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
      return report(req, env);
    }
    if (url.pathname.startsWith('/api/')) return json({ ok: false, error: 'not_found' }, 404);
    if (url.pathname === '/compare/' && url.searchParams.has('a')) return compare(req, url, env);
    return env.ASSETS.fetch(req);
  },
};
