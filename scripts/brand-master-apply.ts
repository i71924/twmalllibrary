// 品牌主檔第二輪（P0-1）：比對兩個 Claude 的查證結果、驗證證據，自動寫入有把握的，其餘整理給人工確認。
//
// 輸入：raw/brand-master/batch-*/pairs.json 與兩份答案（claude.json、claude-2.json）
// 自動寫入的條件（三項都要）：
//   1. 兩份答案的 relation 相同，且是 same／sub／sub_rev（same 時要保留的名稱也相同）
//   2. 沒有人標 low，至少一人標 high
//   3. 至少一則證據通過驗證：網頁打得開、原文逐字在頁面上、網域在白名單（商場官網、品牌官網、新聞）
// 兩份都說 different → 不動。其餘（意見不一致、證據沒過、uncertain）→ raw/brand-master/review.yaml 給人工確認。
// 人工確認：在 review.yaml 每筆的 decision 填 same／sub／sub_rev／different，再跑 --confirm。
//
// 用法：
//   npx tsx scripts/brand-master-apply.ts [--dry]              驗證並寫入自動通過的
//   npx tsx scripts/brand-master-apply.ts --confirm [--dry]    寫入 review.yaml 裡填了 decision 的
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { Brand } from '../src/lib/schema.ts';
import { ROOT, brandKey } from '../scrapers/lib/store.ts';
import { loadBrands, loadMalls, logBrandChanges, recordRedirects, renameUnitBrands, writeYaml } from './lib/brands.ts';
import { TRUSTED, brandLatinKeys, findQuote, getPage, hostOf, loadSources, norm, tierOf, unsafeUrl } from './lib/evidence.ts';

const argv = process.argv.slice(2);
const DRY = argv.includes('--dry');
const CONFIRM = argv.includes('--confirm');
const OUT = path.join(ROOT, 'raw/brand-master');
const REVIEW = path.join(OUT, 'review.yaml');

type Rel = 'same' | 'sub' | 'sub_rev' | 'different' | 'uncertain';
type Answer = { no: number; a: string; b: string; relation: Rel; keep: string | null; confidence: 'high' | 'medium' | 'low'; evidence: { url: string; quote: string }[]; note?: string; source?: string };
type Decision = { a: string; b: string; relation: 'same' | 'sub' | 'sub_rev'; keep?: string | null; note: string; by: string };

const brands = loadBrands();
const malls = loadMalls();
const B = (id: string) => brands.get(id)?.b;

// ---- 決定要做什麼 ----
const decisions: Decision[] = [];
const review: Record<string, unknown>[] = [];
let agreedDifferent = 0;

if (CONFIRM) {
  const items = (YAML.parse(fs.readFileSync(REVIEW, 'utf8')) ?? []) as { a: string; b: string; decision?: string | null; keep?: string | null; note?: string }[];
  for (const it of items) {
    const d = it.decision?.trim();
    if (!d) continue;
    if (d === 'different') continue;
    if (!B(it.a) || !B(it.b)) {
      console.log(`略過：${it.a}／${it.b} 已不存在（之前已合併）`);
      continue;
    }
    if (!['same', 'sub', 'sub_rev'].includes(d)) throw new Error(`decision 只能填 same／sub／sub_rev／different：${it.a} ${it.b} 填了 ${d}`);
    decisions.push({ a: it.a, b: it.b, relation: d as Decision['relation'], keep: it.keep ?? null, note: it.note ?? '人工確認', by: 'brand-master-apply（人工確認）' });
  }
} else {
  const sources = loadSources({
    mall: [...new Set(malls.flatMap(({ m }) => [m.website, m.meta?.source_url]).filter(Boolean).map((u) => hostOf(u as string)))],
    brandSites: [...new Set([...brands.values()].map((e) => e.b.website).filter(Boolean).map((u) => hostOf(u as string)))],
  });
  const verify = async (ans: Answer) => {
    const names = [ans.a, ans.b].flatMap((id) => (B(id) ? [B(id)!.name, ...B(id)!.aliases] : []));
    const keys = brandLatinKeys(names);
    const out: string[] = [];
    for (const e of ans.evidence ?? []) {
      if (unsafeUrl(e.url) || norm(e.quote ?? '').length < 4) continue;
      const tier = tierOf(e.url, sources, keys);
      if (!TRUSTED.includes(tier)) continue;
      const page = await getPage(e.url, { browser: false, refresh: false, needle: norm(e.quote.split(/…|\.{3,}/)[0]) });
      if (page.ok && findQuote(page, e.quote)) out.push(e.url);
    }
    return out;
  };

  for (const dir of fs.readdirSync(OUT).filter((d) => d.startsWith('batch-')).sort()) {
    const pairs = JSON.parse(fs.readFileSync(path.join(OUT, dir, 'pairs.json'), 'utf8')) as { a: string; b: string; hint: string }[];
    const files = ['claude.json', 'claude-2.json'].map((f) => path.join(OUT, dir, f));
    if (!files.every((f) => fs.existsSync(f))) {
      console.log(`${dir}：答案還沒齊，略過`);
      continue;
    }
    const [x, y] = files.map((f) => (JSON.parse(fs.readFileSync(f, 'utf8')) as Answer[]).filter(Boolean));
    const find = (list: Answer[], p: { a: string; b: string }) => list.find((r) => r.a === p.a && r.b === p.b) ?? list.find((r) => r.a === p.b && r.b === p.a);
    let auto = 0;
    for (const p of pairs) {
      if (!B(p.a) || !B(p.b)) continue; // 已被合併掉
      const r1 = find(x, p);
      const r2 = find(y, p);
      const rels = [r1?.relation ?? 'uncertain', r2?.relation ?? 'uncertain'];
      if (rels.every((r) => r === 'different')) {
        agreedDifferent++;
        continue;
      }
      // 一個 different、一個 uncertain：當作不同品牌，不動
      if (rels.includes('different') && rels.includes('uncertain')) {
        agreedDifferent++;
        continue;
      }
      const reasons: string[] = [];
      const same = rels[0] === rels[1] && rels[0] !== 'uncertain';
      if (!same) reasons.push('兩個查證者意見不同');
      const conf = [r1?.confidence, r2?.confidence];
      if (conf.includes('low')) reasons.push('有人標 low');
      if (!conf.includes('high')) reasons.push('沒有人標 high');
      if (rels[0] === 'same' && same && brandKey(r1?.keep ?? '') !== brandKey(r2?.keep ?? '')) reasons.push('要保留的名稱不同');
      let verified: string[] = [];
      if (same && !reasons.length) {
        verified = [...(await verify(r1!)), ...(await verify(r2!))];
        if (!verified.length) reasons.push('證據沒有通過驗證（原文不在頁面上或網域不在白名單）');
      }
      if (!reasons.length) {
        decisions.push({ a: p.a, b: p.b, relation: rels[0] as Decision['relation'], keep: r1!.keep, note: `${r1!.note ?? ''}（證據：${verified[0]}）`, by: 'brand-master-apply（兩個 Claude 一致＋證據驗證）' });
        auto++;
      } else {
        review.push({
          a: p.a,
          a_name: B(p.a)!.name,
          b: p.b,
          b_name: B(p.b)!.name,
          hint: p.hint,
          why: reasons.join('；'),
          opinions: [r1, r2].map((r, i) => (r ? `${r.source ?? ['claude', 'claude-2'][i]}：${r.relation}（${r.confidence}）${r.keep ? ` 保留「${r.keep}」` : ''} — ${r.note ?? ''}${r.evidence?.[0] ? ` ${r.evidence[0].url}` : ''}` : '（沒有答案）')),
          decision: null,
          keep: null,
        });
      }
    }
    console.log(`${dir}：自動通過 ${auto} 組`);
  }
}

// ---- 寫入 ----
// 合併（union-find：A＝B、B＝C 時三個併成一筆）
const rename = new Map<string, string>();
const root = (id: string): string => (rename.has(id) ? root(rename.get(id)!) : id);
const changes: Parameters<typeof logBrandChanges>[0] = [];
const dirty = new Set<string>();
for (const d of decisions.filter((d) => d.relation === 'same')) {
  const [ra, rb] = [root(d.a), root(d.b)];
  if (ra === rb) continue;
  // 保留：名稱等於 keep 的那個；沒有就保留 A（據點多的）
  const keepId = d.keep && brandKey(B(rb)!.name) === brandKey(d.keep) ? rb : ra;
  const dropId = keepId === ra ? rb : ra;
  const keep = B(keepId)!;
  const drop = B(dropId)!;
  keep.aliases = [...new Set([...keep.aliases, drop.name, ...drop.aliases])].filter((x) => brandKey(x) !== brandKey(keep.name));
  keep.name_zh ??= drop.name_zh;
  keep.category ??= drop.category;
  keep.website ??= drop.website;
  keep.parent ??= drop.parent;
  rename.set(dropId, keepId);
  dirty.add(keepId);
  console.log(`合併：${drop.name} → ${keep.name}`);
}
// 子品牌指向被合併掉的改指保留的
for (const { b } of brands.values()) if (b.parent && rename.has(b.parent)) (b.parent = root(b.parent), dirty.add(b.id));
// 掛主品牌（只能一層：主品牌若本身是子品牌就掛它的主品牌；子品牌底下若還有子品牌，一起改掛）
for (const d of decisions.filter((d) => d.relation !== 'same')) {
  let [parent, child] = d.relation === 'sub' ? [root(d.a), root(d.b)] : [root(d.b), root(d.a)];
  if (parent === child) continue;
  parent = B(parent)!.parent ?? parent;
  if (parent === child) continue;
  const c = B(child)!;
  if (c.parent === parent) continue;
  c.parent = parent;
  dirty.add(child);
  changes.push({ action: 'parent', from: child, to: parent, note: d.note.slice(0, 200) });
  for (const { b } of brands.values())
    if (b.parent === child) (b.parent = parent, dirty.add(b.id), changes.push({ action: 'parent', from: b.id, to: parent, note: `原主品牌 ${child} 改掛 ${parent}` }));
  console.log(`子品牌：${c.name} → ${B(parent)!.name}`);
}

if (!DRY) {
  for (const id of rename.keys()) fs.unlinkSync(brands.get(id)!.file);
  for (const id of dirty) if (!rename.has(id)) writeYaml(brands.get(id)!.file, Brand.parse(brands.get(id)!.b));
  const resolved = new Map([...rename.keys()].map((k) => [k, root(k)]));
  for (const e of renameUnitBrands(malls, resolved)) writeYaml(e.file, e.m);
  recordRedirects(resolved);
  logBrandChanges(changes, decisions[0]?.by);
  if (!CONFIRM)
    fs.writeFileSync(
      REVIEW,
      `# 品牌主檔第二輪：需要人工確認的配對（${review.length} 組）\n# decision 填 same（同一品牌，合併）／sub（B 是 A 的子品牌）／sub_rev（A 是 B 的子品牌）／different（不同品牌，不動）\n# same 時 keep 可填要保留的名稱（不填就保留 A）。填完跑：npx tsx scripts/brand-master-apply.ts --confirm\n` +
        YAML.stringify(review, { lineWidth: 0 }),
    );
}
console.log(`\n合併 ${rename.size} 組、掛主品牌 ${changes.length} 個；兩邊都判不同 ${agreedDifferent} 組；待人工確認 ${review.length} 組${DRY ? '（試算，未寫檔）' : ''}`);
