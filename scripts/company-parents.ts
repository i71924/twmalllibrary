// 從經濟部商工登記（g0v 公司資料 API）補公司的「董監事所代表法人」，用來判斷母公司與集團（docs/BRAND-COMPANY.md）。
// 用法：npx tsx scripts/company-parents.ts [--all] [--dry]
// 預設只處理有品牌指向的公司；--all 含商場營運公司。只記法人名稱與席次，不記個人姓名。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { Brand, Company } from '../src/lib/schema.ts';
import { ROOT } from '../scrapers/lib/store.ts';
import { sleep } from '../scrapers/lib/http.ts';

const DATA = path.join(ROOT, 'data');
const all = process.argv.includes('--all');
const dry = process.argv.includes('--dry');
const TODAY = process.env.TODAY ?? new Date().toISOString().slice(0, 10);
const read = (f: string) => YAML.parse(fs.readFileSync(f, 'utf8'));
const used = new Set(
  fs.readdirSync(path.join(DATA, 'brands')).map((f) => Brand.parse(read(path.join(DATA, 'brands', f))).company).filter(Boolean),
);
async function api(p: string) {
  await sleep(700);
  const res = await fetch(`https://company.g0v.ronny.tw/api/${p}`, { signal: AbortSignal.timeout(25000) });
  return (await res.json()) as { data?: unknown };
}
/** 法人名稱 → 統編（名稱完全相同才算） */
async function taxOf(name: string): Promise<string | null> {
  const d = (await api(`search?q=${encodeURIComponent(name)}`)).data as { 公司名稱?: string | string[]; 統一編號?: string }[] | undefined;
  const hit = (d ?? []).find((x) => (Array.isArray(x.公司名稱) ? x.公司名稱[0] : x.公司名稱) === name);
  return hit?.統一編號 ?? null;
}
const dir = path.join(DATA, 'companies');
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.yaml'))) {
  const c = Company.parse(read(path.join(dir, f)));
  if (!c.tax_id || (!all && !used.has(c.id))) continue;
  const d = (await api(`show/${c.tax_id}`)).data as Record<string, unknown> | undefined;
  if (!d) { console.log(`⚠ ${c.name}：查無登記資料`); continue; }
  const board = (d['董監事名單'] ?? []) as { 所代表法人?: [number | string, string] }[];
  const seats = new Map<string, { id: string | null; n: number }>();
  for (const m of board) {
    const [id, name] = m.所代表法人 ?? [];
    if (!name) continue;
    const x = seats.get(name) ?? { id: id ? String(id) : null, n: 0 };
    x.n++;
    seats.set(name, x);
  }
  const parents = [];
  for (const [name, x] of [...seats].sort((a, b) => b[1].n - a[1].n)) parents.push({ name, tax_id: x.id && /^\d{8}$/.test(x.id) ? x.id : await taxOf(name), seats: x.n, of: board.length });
  c.registry = { status: (d['登記現況'] as string) || c.registry?.status || '未提供（g0v 查無登記現況）', checked_on: TODAY, parents };
  console.log(`${c.name}：${parents.map((p) => `${p.name}${p.tax_id ? `(${p.tax_id})` : ''} ${p.seats}/${p.of}`).join('、') || '（董監事無法人代表）'}`);
  if (!dry) fs.writeFileSync(path.join(dir, f), YAML.stringify(c, { lineWidth: 0 }));
}
