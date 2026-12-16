// 品牌主檔整理（P0-1）：用規則找「同一品牌的不同寫法」與「子品牌／產品線」。
//
// 自動套用（高把握）：
//   1. 異體字合併：換掉常見異體字（麺→麵、鷄→雞、楽→樂…）後名稱相同 → 合併成一筆（改寫櫃位、留別名、301 轉址）
//   2. 子品牌：英文名稱是「主品牌英文名＋產品線字尾」（KIDS、GOLF、BEAUTY、MEN、JEWELRY…）→ 掛 parent
//   3. MANUAL 清單：人工判定的合併與子品牌（拼字錯誤、只有中文名的分店等）
// 只列出、不套用（雜訊多，要人工或 AI 查證）：英文差一個字母、純中文名對到中英並列品牌、字尾不在白名單的子品牌候選。
// 清單寫到 raw/brand-master/candidates.md。
//
// 用法：npx tsx scripts/brand-master.ts [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { Brand } from '../src/lib/schema.ts';
import { brandKey } from '../scrapers/lib/store.ts';
import { DATA, loadBrands, loadMalls, locationCounts, logBrandChanges, recordRedirects, renameUnitBrands, writeYaml } from './lib/brands.ts';

const DRY = process.argv.includes('--dry');
const brands = loadBrands();
const malls = loadMalls();
const locs = locationCounts(malls);
const name = (id: string) => brands.get(id)?.b.name ?? id;

// ---- 人工判定（2026-12-16，依品牌官網與常識；review 維持 pending，等 AI 查證批次確認） ----
const MANUAL_MERGE: [string, string, string][] = [
  ['buger-king-漢堡王', '漢堡王', '拼字錯誤（Buger → Burger）'],
  ['louis-vuitton-lv', 'louis-vuitton', '「Louis Vuitton / LV」是同一品牌'],
];
const MANUAL_PARENT: [string, string, string][] = [
  ['chanel-beauty', 'chanel-香奈兒', 'CHANEL 彩妝香水線'],
  ['chanel-jewelry-香奈兒高級珠寶', 'chanel-香奈兒', 'CHANEL 高級珠寶'],
  ['chanel-shoes-香奈兒鞋履', 'chanel-香奈兒', 'CHANEL 鞋履'],
  ['香奈兒台北101腕錶暨珠寶店', 'chanel-香奈兒', 'CHANEL 腕錶珠寶店'],
  ['dior-beauty', 'dior', 'DIOR 彩妝香水線'],
  ['dior-men', 'dior', 'DIOR 男裝'],
  ['christian-dior迪奧香氛世家', 'dior', 'DIOR 香氛'],
];

// 國際品牌的台灣通用中文名（只填名稱裡沒有中文、台灣官方或媒體普遍使用的譯名；讓「優衣庫」也找得到 UNIQLO）
const ZH_NAME: Record<string, string> = {
  uniqlo: '優衣庫', nike: '耐吉', dior: '迪奧', prada: '普拉達', gucci: '古馳', 'hermès': '愛馬仕', 'new-balance': '紐巴倫',
  skechers: '斯凱奇', puma: '彪馬', muji: '無印良品', 'louis-vuitton': '路易威登', cartier: '卡地亞', 'tiffany-and-co': '蒂芙尼',
  ikea: '宜家家居',
};

// 字尾在白名單、但看不出是同一家公司的產品線（可能是同名的不同品牌、或多品牌選物店）→ 不自動掛，列入候選
const SKIP_PARENT_NAMES = new Set(
  ['Bella Couture', 'COR beauty', 'expo BEAUTY', 'expo SELECT', 'GOGO SPORT', 'GOGO SPORTS', 'VIBE KIDS', 'WINNIE JEWELRY-唯你珠寶', 'EDOX select', 'ALLSAINTS JEWELRY', 'ALL BLACK COLLECTION', 'ISPO GOLF', 'GISH Beauty', 'VERVE WOMEN'],
);

// ---- 1. 異體字 ----
const VARIANT: Record<string, string> = { 麺: '麵', 亀: '龜', 臺: '台', 衞: '衛', 峯: '峰', 鷄: '雞', 鉄: '鐵', 広: '廣', 楽: '樂', 沢: '澤', 専: '專' };
const vkey = (s: string) => brandKey([...s.normalize('NFKC')].map((c) => VARIANT[c] ?? c).join(''));
const byV = new Map<string, Set<string>>();
for (const { b } of brands.values()) for (const n of [b.name, ...b.aliases]) byV.set(vkey(n), (byV.get(vkey(n)) ?? new Set()).add(b.id));

const rename = new Map<string, string>();
const mergeNotes = new Map<string, string>();
const keepOf = (ids: string[]) => [...ids].sort((a, b) => (locs.get(b) ?? 0) - (locs.get(a) ?? 0) || name(a).length - name(b).length)[0];
for (const set of byV.values()) {
  const ids = [...set].filter((id) => !rename.has(id));
  if (ids.length < 2) continue;
  const keep = keepOf(ids);
  for (const id of ids) if (id !== keep) (rename.set(id, keep), mergeNotes.set(id, '異體字寫法相同'));
}
for (const [from, to, note] of MANUAL_MERGE) if (brands.has(from) && brands.has(to)) (rename.set(from, to), mergeNotes.set(from, note));

// ---- 2. 子品牌（英文字尾白名單） ----
const LINE_SUFFIX = new Set(
  'KIDS|GOLF|BEAUTY|MEN|JEWELRY|JEWELLERY|WOMEN|HOMME|FEMME|LADIES|CHILDREN|ORIGINALS|ADIDAS ORIGINALS|YOUNG ATHLETES|SPORT|SPORTS|SWIM|SELECT|JUNIOR|BABY|COLLECTION|COUTURE|SHOES|ACCESSORIES|EYEWEAR|UNDERWEAR'.split('|'),
);
const GENERIC_ONE = new Set('THE CAFE COFFEE NEW STORE SHOP HOME LIFE STYLE'.split(' '));
const latin = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase().replace(/['’]/g, '').match(/[A-Z0-9]+/g) ?? [];
const words = [...brands.values()].filter(({ b }) => !rename.has(b.id)).map(({ b }) => ({ id: b.id, w: latin(b.name) })).filter((x) => x.w.length);
const byFirst = new Map<string, typeof words>();
for (const x of words) byFirst.set(x.w[0], [...(byFirst.get(x.w[0]) ?? []), x]);

const parentOf = new Map<string, { to: string; note: string }>();
const unsureParent: string[] = [];
// 給第二輪 AI 查證用的配對（scripts/brand-master-batch.ts 讀取）
const candPairs: { a: string; b: string; kind: string; hint: string }[] = [];
for (const x of words) {
  if (x.w.length < 2) continue;
  // 最長的前綴當主品牌（ADIDAS ORIGINALS KIDS → ADIDAS ORIGINALS 而不是 ADIDAS）；主品牌本身不能是子品牌
  const cands = (byFirst.get(x.w[0]) ?? [])
    .filter((y) => y.id !== x.id && y.w.length < x.w.length && y.w.join('').length >= 3 && !(y.w.length === 1 && GENERIC_ONE.has(y.w[0])) && y.w.every((w, i) => x.w[i] === w))
    .sort((a, b) => b.w.length - a.w.length || (locs.get(b.id) ?? 0) - (locs.get(a.id) ?? 0));
  const y = cands[0];
  if (!y) continue;
  const suffix = x.w.slice(y.w.length).join(' ');
  if (LINE_SUFFIX.has(suffix) && !SKIP_PARENT_NAMES.has(name(x.id))) parentOf.set(x.id, { to: y.id, note: `產品線字尾 ${suffix}` });
  else candPairs.push({ a: y.id, b: x.id, kind: 'sub?', hint: `多出「${suffix}」` }), unsureParent.push(`- ${name(x.id)}（${locs.get(x.id) ?? 0} 櫃）→ ${name(y.id)}（${locs.get(y.id) ?? 0} 櫃）？多出「${suffix}」`);
}
for (const [c, p, note] of MANUAL_PARENT) if (brands.has(c) && brands.has(p)) parentOf.set(c, { to: p, note });
// 主品牌被合併掉時改指向保留的；主品牌自己是子品牌時往上找一層（只能一層）
for (const [c, v] of parentOf) {
  let to = rename.get(v.to) ?? v.to;
  to = parentOf.get(to)?.to ?? brands.get(to)?.b.parent ?? to;
  if (to === c || rename.has(c)) parentOf.delete(c);
  else v.to = to;
}
// 已經是別人主品牌的，不能再當子品牌（避免兩層）
const isParent = new Set([...parentOf.values()].map((v) => v.to));
for (const c of [...parentOf.keys()]) if (isParent.has(c)) parentOf.delete(c);

// ---- 只列出的候選 ----
const lev = (a: string, b: string) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};
const L = words.map((x) => ({ id: x.id, k: x.w.join(' ') })).filter((x) => x.k.replace(/ /g, '').length >= 5);
const typos: string[] = [];
for (let i = 0; i < L.length; i++)
  for (let j = i + 1; j < L.length; j++)
    if (L[i].k !== L[j].k && Math.abs(L[i].k.length - L[j].k.length) <= 1 && lev(L[i].k, L[j].k) === 1)
      candPairs.push({ a: L[i].id, b: L[j].id, kind: 'typo?', hint: '英文差一個字母' }), typos.push(`- ${name(L[i].id)}（${locs.get(L[i].id) ?? 0} 櫃）／${name(L[j].id)}（${locs.get(L[j].id) ?? 0} 櫃）`);
const han = (s: string) => (s.normalize('NFKC').match(/\p{Script=Han}+/gu) ?? []).join('');
const dict = new Map<string, string>();
for (const { id, w } of words) if (w.join('').length >= 3 && han(name(id)).length >= 2) dict.set(han(name(id)), id);
const hanOnly: string[] = [];
for (const { b } of brands.values()) {
  if (rename.has(b.id) || latin(b.name).length) continue;
  const t = dict.get(han(b.name));
  if (t && t !== b.id) candPairs.push({ a: t, b: b.id, kind: 'zh?', hint: '中文名相同' }), hanOnly.push(`- ${b.name}（${locs.get(b.id) ?? 0} 櫃）＝ ${name(t)}（${locs.get(t) ?? 0} 櫃）？`);
}

// ---- 寫入 ----
const changes: Parameters<typeof logBrandChanges>[0] = [];
const dirty = new Set<string>();
for (const [id, zh] of Object.entries(ZH_NAME)) {
  const b = brands.get(id)?.b;
  if (b && !b.name_zh && !/\p{Script=Han}/u.test(b.name)) (b.name_zh = zh, dirty.add(id), console.log(`中文名：${b.name} → ${zh}`));
}
// 合併：保留的品牌加別名、補分類；被併掉的刪檔；子品牌指向被併掉的改指保留的
for (const [from, to] of rename) {
  const keep = brands.get(to)!.b;
  const o = brands.get(from)!.b;
  keep.aliases = [...new Set([...keep.aliases, o.name, ...o.aliases])].filter((a) => brandKey(a) !== brandKey(keep.name));
  keep.category ??= o.category;
  keep.website ??= o.website;
  dirty.add(to);
  console.log(`合併：${o.name} → ${keep.name}（${mergeNotes.get(from)}）`);
}
for (const { b } of brands.values()) if (b.parent && rename.has(b.parent)) (b.parent = rename.get(b.parent)!, dirty.add(b.id));
for (const [c, { to, note }] of parentOf) {
  const b = brands.get(c)!.b;
  if (b.parent === to) continue;
  b.parent = to;
  dirty.add(c);
  changes.push({ action: 'parent', from: c, to, note });
  console.log(`子品牌：${b.name} → ${name(to)}（${note}）`);
}
if (!DRY) {
  for (const [from] of rename) fs.unlinkSync(brands.get(from)!.file);
  for (const id of dirty) if (!rename.has(id)) writeYaml(brands.get(id)!.file, Brand.parse(brands.get(id)!.b));
  for (const e of renameUnitBrands(malls, rename)) writeYaml(e.file, e.m);
  recordRedirects(rename); // 也會寫合併的變更紀錄
  logBrandChanges(changes);
}

const out = path.join(DATA, '..', 'raw', 'brand-master');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'candidates.json'), JSON.stringify(candPairs, null, 1));
fs.writeFileSync(
  path.join(out, 'candidates.md'),
  [
    `# 品牌主檔待查證候選（${new Date().toISOString().slice(0, 10)}，scripts/brand-master.ts 產生，未套用）`,
    `\n## 子品牌候選：字尾不在白名單（${unsureParent.length}）\n`,
    ...unsureParent,
    `\n## 英文差一個字母（${typos.length}）\n`,
    ...typos,
    `\n## 純中文名對到中英並列品牌（${hanOnly.length}）\n`,
    ...hanOnly,
  ].join('\n') + '\n',
);
console.log(`\n合併 ${rename.size} 筆、掛主品牌 ${changes.length} 筆；待查證候選：子品牌 ${unsureParent.length}、拼字 ${typos.length}、中文名 ${hanOnly.length}（raw/brand-master/candidates.md）${DRY ? '（試算，未寫檔）' : ''}`);
