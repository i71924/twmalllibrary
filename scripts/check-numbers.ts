// 全站數字對帳（建置後執行，`npm run build` 的最後一步；也可單獨跑 `npm run check:numbers`）。
//
// 做法：頁面上要對帳的數字都加了 data-stat="口徑:項目" 標記。本程式讀 dist/ 裡建好的 HTML，
// 1. 同一個標記（同一口徑）在所有頁面上必須是同一個數字；
// 2. 不同口徑之間的關係必須成立（例如：全部商場＝營業中＋籌備中＋已歇業、集團內＋集團外＝全站）。
// 口徑不同的數字必須用不同的標記，頁面上也要寫出口徑（例如商場列表的篩選含籌備中、已歇業）。
// 任何一條不成立就以錯誤結束，建置失敗、不會部署。
import fs from 'node:fs';
import path from 'node:path';
import { fmtPct } from '../src/lib/format';

const DIST = path.resolve(process.argv[2] ?? 'dist');

// 要核對的頁面（相對 dist）
const PAGES: Record<string, string> = {
  首頁: 'index.html',
  商場列表: 'malls/index.html',
  集團: 'groups/index.html',
  資料說明: 'about/index.html',
  地圖: 'map/index.html',
  比較: 'compare/index.html',
  品牌總覽: 'brands/index.html',
  業種分類: 'categories/index.html',
  近期異動: 'updates/index.html',
  訂閱: 'subscribe/index.html',
  資料品質: 'quality/index.html',
};
// 業種分類詳情頁也要核對（品牌數要和分類總覽一致）
const catDir = path.join(DIST, 'categories');
if (fs.existsSync(catDir))
  for (const d of fs.readdirSync(catDir))
    if (fs.existsSync(path.join(catDir, d, 'index.html'))) PAGES[`分類 ${d}`] = `categories/${d}/index.html`;

// 每個口徑至少要出現在這些頁面（頁面改版拿掉數字時會被抓到）
const REQUIRED: Record<string, string[]> = {
  'malls.active': ['首頁', '商場列表', '集團', '資料說明'],
  'malls.listed': ['首頁', '商場列表', '比較'],
  'malls.pending': ['商場列表', '地圖', '比較'],
  'malls.all': ['商場列表'],
  'malls.complete': ['首頁', '商場列表', '資料說明'],
  'malls.partial': ['首頁', '商場列表', '資料說明'],
  'coverage.complete.pct': ['首頁', '資料說明'],
  'coverage.partial.pct': ['首頁', '資料說明'],
  'coverage.pending.pct': ['首頁', '資料說明'],
  'units.active': ['首頁', '集團', '資料說明', '近期異動'],
  'events.total': ['近期異動', '訂閱'],
  'recon.ever': ['近期異動'],
  'brands.active': ['首頁', '資料說明', '品牌總覽', '業種分類'],
  'coverage.pct': ['首頁', '資料說明'],
  'map.total': ['地圖'],
  'groups.in.malls': ['集團'],
  'groups.out.malls': ['集團'],
  'brands.classified': ['業種分類'],
};

type Seen = { page: string; raw: string; v: number | null };
const stats = new Map<string, Seen[]>();
const errors: string[] = [];

const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&amp;/g, '&').trim();
const num = (raw: string) => {
  const t = raw.replace(/[,%\s]/g, '');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};

for (const [page, rel] of Object.entries(PAGES)) {
  const file = path.join(DIST, rel);
  if (!fs.existsSync(file)) {
    errors.push(`找不到頁面 ${rel}（${page}）`);
    continue;
  }
  const html = fs.readFileSync(file, 'utf8');
  for (const m of html.matchAll(/data-stat="([^"]+)"[^>]*>([^<]*)</g)) {
    const key = decode(m[1]);
    const raw = decode(m[2]);
    const list = stats.get(key) ?? [];
    list.push({ page, raw, v: num(raw) });
    stats.set(key, list);
  }
}

// 1. 同口徑同數字
for (const [key, list] of stats) {
  const bad = list.filter((x) => x.v === null && !x.raw.startsWith('<'));
  for (const b of bad) errors.push(`${b.page} 的 ${key} 不是數字：「${b.raw}」`);
  const vals = new Set(list.map((x) => x.raw.replace(/[,%\s]/g, '')));
  if (vals.size > 1) errors.push(`${key} 各頁不一致：${list.map((x) => `${x.page}=${x.raw}`).join('、')}`);
}
for (const [key, pages] of Object.entries(REQUIRED))
  for (const p of pages)
    if (!stats.get(key)?.some((x) => x.page === p)) errors.push(`${p} 少了 ${key} 這個數字`);

// 2. 口徑之間的關係
const get = (key: string) => stats.get(key)?.[0]?.v ?? null;
const sum = (prefix: string, page?: string) =>
  [...stats]
    .filter(([k]) => k.startsWith(prefix))
    .flatMap(([, l]) => l.filter((x) => !page || x.page === page).slice(0, 1))
    .reduce((n, x) => n + (x.v ?? 0), 0);
const rules: [string, number | null, number | null][] = [];
const rule = (name: string, a: number | null, b: number | null) => rules.push([name, a, b]);

rule('全部商場＝營業中＋籌備中＋已歇業', get('malls.all'), (get('malls.active') ?? 0) + (get('malls.planned') ?? 0) + (get('malls.closed') ?? 0));
rule('營業中＝已收錄櫃位＋櫃位尚未收錄', get('malls.active'), (get('malls.listed') ?? 0) + (get('malls.pending') ?? 0));
rule('商場列表：各縣市按鈕加總＝全部商場', sum('list.city:'), get('malls.all'));
rule('商場列表：各狀態按鈕加總＝全部商場', sum('list.coverage:'), get('malls.all'));
rule('商場列表：各類型按鈕加總＝全部商場', sum('list.type:'), get('malls.all'));
rule('商場列表：各集團按鈕（含不屬於集團）加總＝全部商場', sum('list.conglomerate:'), get('malls.all'));
rule('商場列表：各櫃位數區間按鈕加總＝已收錄櫃位的商場', sum('list.size:'), get('malls.listed'));
rule('商場列表：各開幕年代按鈕（含未公布）加總＝全部商場', sum('list.era:'), get('malls.all'));
rule('商場列表：完整收錄按鈕＝全站完整收錄', get('list.coverage:complete'), get('malls.complete'));
rule('商場列表：部分收錄按鈕＝全站部分收錄', get('list.coverage:partial'), get('malls.partial'));
rule('已收錄＝完整收錄＋部分收錄', get('malls.listed'), (get('malls.complete') ?? 0) + (get('malls.partial') ?? 0));
rule('商場列表：尚未收錄按鈕＝全站尚未收錄', get('list.coverage:pending'), get('malls.pending'));
rule('商場列表：籌備中按鈕＝全站籌備中', get('list.coverage:planned'), get('malls.planned'));
rule('商場列表：已歇業按鈕＝全站已歇業', get('list.coverage:closed'), get('malls.closed'));
rule('首頁：各縣市營業中加總＝營業中商場', sum('city.active:'), get('malls.active'));
rule('集團頁：集團內＋集團外商場＝營業中商場', (get('groups.in.malls') ?? 0) + (get('groups.out.malls') ?? 0), get('malls.active'));
rule('集團頁：集團內＋集團外櫃位＝營業中櫃位', (get('groups.in.units') ?? 0) + (get('groups.out.units') ?? 0), get('units.active'));
rule('集團頁：各集團商場加總＝集團內商場', sum('group.malls:'), get('groups.in.malls'));
rule('集團頁：各集團櫃位加總＝集團內櫃位', sum('group.units:'), get('groups.in.units'));
rule('集團頁：集團數＝集團卡片數', get('conglomerates.active'), stats.get('conglomerates.active') ? [...stats.keys()].filter((k) => k.startsWith('group.malls:')).length : null);
rule('業種：已分類＋尚未分類＝品牌', (get('brands.classified') ?? 0) + (get('brands.unclassified') ?? 0), get('brands.active'));
rule(
  '業種：各大類品牌數加總＝已分類品牌',
  [...stats].filter(([k]) => k.startsWith('cat.brands:') && !k.slice(11).includes('.')).reduce((n, [, l]) => n + (l.find((x) => x.page === '業種分類')?.v ?? 0), 0),
  get('brands.classified'),
);
rule('近期異動：各類型事件加總＝全部事件', sum('events.', '近期異動') - (get('events.total') ?? 0) - (get('events.pending') ?? 0), get('events.total'));
rule('近期異動：首次收錄＋之後新出現＝收錄過的櫃位', (get('recon.initial') ?? 0) + (get('recon.later') ?? 0), get('recon.ever'));
rule('資料品質：擷取日各區間加總＝已收錄商場', sum('quality.fresh:'), get('malls.listed'));
rule('近期異動：收錄過－已撤櫃＝營業中櫃位', (get('recon.ever') ?? 0) - (get('recon.closed') ?? 0), get('units.active'));
rule('地圖：各類型加總＝地圖商場數', sum('map.type:'), get('map.total'));
rule('地圖：地圖商場＋沒有座標＝營業中商場', (get('map.total') ?? 0) + (get('map.nogeo') ?? 0), get('malls.active'));
rule('資料說明：各類型營業中加總＝營業中商場', sum('type.active:'), get('malls.active'));
rule('資料說明：各類型已收錄加總＝已收錄商場', sum('type.listed:'), get('malls.listed'));
rule('資料說明：各類型櫃位加總＝營業中櫃位', sum('type.units:'), get('units.active'));

// 百分比：用同一個格式函式重算
const pctRule = (name: string, key: string, n: string, d: string) => {
  const shown = stats.get(key)?.[0]?.raw.replace('%', '');
  const a = get(n), b = get(d);
  if (shown === undefined || a === null || b === null) return errors.push(`${name}：缺少數字（${key}、${n}、${d}）`);
  if (shown !== fmtPct((a / b) * 100)) errors.push(`${name}：頁面寫 ${shown}%，應為 ${fmtPct((a / b) * 100)}%`);
};
pctRule('收錄率', 'coverage.pct', 'malls.listed', 'malls.active');
pctRule('完整收錄比例', 'coverage.complete.pct', 'malls.complete', 'malls.active');
pctRule('部分收錄比例', 'coverage.partial.pct', 'malls.partial', 'malls.active');
pctRule('尚未收錄比例', 'coverage.pending.pct', 'malls.pending', 'malls.active');
pctRule('已分類比例', 'brands.classified.pct', 'brands.classified', 'brands.active');

// 分類細類加總不能超過大類（品牌可以只分到大類）
const cats = [...stats.keys()].filter((k) => k.startsWith('cat.brands:')).map((k) => k.slice(11));
for (const top of cats.filter((c) => !c.includes('.'))) {
  const t = get(`cat.brands:${top}`) ?? 0;
  const subs = cats.filter((c) => c.startsWith(top + '.') && c.split('.').length === 2).reduce((n, c) => n + (get(`cat.brands:${c}`) ?? 0), 0);
  if (subs > t) errors.push(`業種 ${top}：細類加總 ${subs} 大於大類 ${t}`);
}

// 比較頁資料檔：商場數＝已收錄、同類型平均的母體加總＝已收錄
const cmpFile = path.join(DIST, 'compare-data.json');
if (fs.existsSync(cmpFile)) {
  const d = JSON.parse(fs.readFileSync(cmpFile, 'utf8')) as { malls: unknown[]; typeAvg: Record<string, { n: number }> };
  rule('比較資料：商場數＝已收錄商場', d.malls.length, get('malls.listed'));
  rule('比較資料：同類型平均的母體加總＝已收錄商場', Object.values(d.typeAvg).reduce((n, t) => n + t.n, 0), get('malls.listed'));
} else errors.push('找不到 compare-data.json');

// 全站 RSS：項目數＝近期異動頁的正式事件數
const rssFile = path.join(DIST, 'feeds/all.xml');
if (fs.existsSync(rssFile)) rule('全站 RSS 項目數＝近期異動正式事件', (fs.readFileSync(rssFile, 'utf8').match(/<item>/g) ?? []).length, get('events.total'));
else errors.push('找不到 feeds/all.xml');

for (const [name, a, b] of rules) if (a === null || b === null || a !== b) errors.push(`${name}：${a ?? '缺'} ≠ ${b ?? '缺'}`);

console.log(`全站數字對帳：${Object.keys(PAGES).length} 頁、${stats.size} 個數字標記、${rules.length + 2} 條口徑關係`);
console.log(
  `  營業中 ${get('malls.active')}（已收錄 ${get('malls.listed')}＝完整 ${get('malls.complete')}＋部分 ${get('malls.partial')}、尚未收錄 ${get('malls.pending')}）、籌備中 ${get('malls.planned')}、已歇業 ${get('malls.closed')}、全部 ${get('malls.all')}；櫃位 ${get('units.active')}；品牌 ${get('brands.active')}（已分類 ${get('brands.classified')}）；收錄率 ${stats.get('coverage.pct')?.[0]?.raw}%`,
);
if (errors.length) {
  console.error(`\n❌ 對帳失敗 ${errors.length} 項：`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log('✅ 各頁數字一致');
