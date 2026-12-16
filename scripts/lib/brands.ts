// 品牌資料的共用讀寫：載入品牌與商場、計算據點數、把被合併的品牌參照改寫到保留的品牌。
// scripts/merge-brands.ts（規則合併）與 scripts/ai-apply.ts（AI 驗證後合併）共用。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { Brand, Mall } from '../../src/lib/schema.ts';
import { ROOT } from '../../scrapers/lib/store.ts';

export const DATA = path.join(ROOT, 'data');
const read = (f: string) => YAML.parse(fs.readFileSync(f, 'utf8'));
export const writeYaml = (f: string, o: unknown) => fs.writeFileSync(f, YAML.stringify(o, { lineWidth: 0 }));
const yamlFiles = (dir: string) => fs.readdirSync(path.join(DATA, dir)).filter((f) => f.endsWith('.yaml'));

export type BrandEntry = { b: Brand; file: string };
export type MallEntry = { m: Mall; file: string };

export const loadBrands = () =>
  new Map(
    yamlFiles('brands').map((f) => {
      const b = Brand.parse(read(path.join(DATA, 'brands', f)));
      return [b.id, { b, file: path.join(DATA, 'brands', f) }] as const;
    }),
  );

export const loadMalls = (): MallEntry[] =>
  yamlFiles('malls').map((f) => ({ m: Mall.parse(read(path.join(DATA, 'malls', f))), file: path.join(DATA, 'malls', f) }));

/** 每個品牌有幾個櫃位（含已撤櫃），合併時用來決定保留哪一筆 */
export function locationCounts(malls: MallEntry[]) {
  const locs = new Map<string, number>();
  for (const { m } of malls)
    for (const b of m.buildings) for (const fl of b.floors) for (const u of fl.units) for (const id of u.brands) locs.set(id, (locs.get(id) ?? 0) + 1);
  return locs;
}

/** 依 rename（被併掉的 id → 保留的 id）改寫所有櫃位的品牌參照，回傳有變動的商場 */
export function renameUnitBrands(malls: MallEntry[], rename: Map<string, string>) {
  const changed: MallEntry[] = [];
  for (const entry of malls) {
    let dirty = false;
    for (const b of entry.m.buildings)
      for (const fl of b.floors)
        for (const u of fl.units) {
          const next = [...new Set(u.brands.map((id) => rename.get(id) ?? id))];
          if (next.join() !== u.brands.join()) {
            u.brands = next;
            dirty = true;
          }
        }
    if (dirty) changed.push(entry);
  }
  return changed;
}

export type BrandChange = { date: string; action: 'merge' | 'parent' | 'unparent' | 'split'; from: string; to: string | null; by: string; note?: string };

/**
 * 品牌變更紀錄（P0-1）：誰（哪支程式／人工）、何時、把什麼併到哪裡或掛到哪個主品牌。
 * 寫在 data/brand-changes.yaml（新的在最後），網站「品牌歸戶紀錄」頁會列出。
 */
export function logBrandChanges(entries: Omit<BrandChange, 'date' | 'by'>[], by = path.basename(process.argv[1] ?? 'manual').replace(/\.m?ts$/, '')) {
  if (!entries.length) return;
  const file = path.join(DATA, 'brand-changes.yaml');
  const date = process.env.TODAY ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  const prev = (fs.existsSync(file) ? (YAML.parse(fs.readFileSync(file, 'utf8')) ?? []) : []) as BrandChange[];
  const next = [...prev, ...entries.map((e) => ({ date, ...e, by }))];
  fs.writeFileSync(file, '# 品牌變更紀錄（合併、掛主品牌、拆分）。由程式自動寫入，新的在最後。\n' + YAML.stringify(next, { lineWidth: 0 }));
}

/**
 * 記錄品牌合併的轉址（被併掉的 id → 保留的 id），寫在 data/redirects.yaml。
 * 建置時 scripts/gen-redirects.ts 會把它轉成 Cloudflare 的 _redirects（301），
 * 舊的品牌網址（例如別人分享出去的連結）才不會變成找不到頁面。
 * 連續合併（A→B、之後 B→C）會一併改成 A→C。
 */
export function recordRedirects(rename: Map<string, string>) {
  if (!rename.size) return;
  const file = path.join(DATA, 'redirects.yaml');
  const doc = (fs.existsSync(file) ? (YAML.parse(fs.readFileSync(file, 'utf8')) ?? {}) : {}) as { brands?: Record<string, string>; malls?: Record<string, string> };
  const map = { ...(doc.brands ?? {}) };
  for (const [from, to] of rename) if (from !== to) map[from] = to;
  logBrandChanges([...rename].filter(([f, t]) => f !== t).map(([from, to]) => ({ action: 'merge' as const, from, to })));
  const final = (id: string, seen = new Set<string>()): string => (map[id] && !seen.has(id) ? final(map[id], seen.add(id)) : id);
  for (const k of Object.keys(map)) map[k] = final(map[k]);
  for (const k of Object.keys(map)) if (map[k] === k) delete map[k];
  const sorted = Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(
    file,
    '# 合併後的舊網址轉址（被併掉的 id → 保留的 id），建置時轉成 _redirects。\n' +
      '# malls：商場合併（人工寫，見 docs/ENTITY.md）；brands：品牌合併（由合併程式自動寫入）。\n' +
      // 商場轉址是人工寫的，要原樣保留
      YAML.stringify({ ...(doc.malls ? { malls: doc.malls } : {}), brands: sorted }, { lineWidth: 0 }),
  );
}
