// 把驗證過的「品牌的台灣經營公司」寫進 data/brands 與 data/companies（docs/BRAND-COMPANY.md）。
// 用法：npx tsx scripts/brand-company-apply.ts <資料夾> [--confirm <確認清單.yaml>] [--dry]
// - 自動通過（result.json 的 status: auto）的直接寫入
// - 確認清單：人工（或 Claude 代填、使用者看過）決定的項目，格式：
//     - id: 品牌 id
//       tax_id: '12345678'        # 採用哪個統編（必須是某位查證者給的、且驗證時引述有找到）
//       operation: distributor    # 可省略，省略時用兩位一致的值
//       owner: { name: ..., country: ... }  # 可省略
//       note: 為什麼這樣判
//   tax_id 填 null 表示「確認查不到」，不寫入。
// 同一統編只建一家公司；已存在的公司（例如商場營運公司）直接沿用。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { Brand, Company } from '../src/lib/schema.ts';
import { ROOT } from '../scrapers/lib/store.ts';
const DATA = path.join(ROOT, 'data');
import { hostOf } from './lib/evidence.ts';

const args = process.argv.slice(2);
const dir = args[0];
const dry = args.includes('--dry');
const ci = args.indexOf('--confirm');
const confirm = ci >= 0 ? (YAML.parse(fs.readFileSync(args[ci + 1], 'utf8')) as Conf[]) : [];
type Conf = { id: string; tax_id: string | null; operation?: string; owner?: { name: string; country: string | null } | null; note?: string };
const TODAY = process.env.TODAY ?? new Date().toISOString().slice(0, 10);

type Ans = { src: string; company_name: string; tax_id: string | null; operation: string; owner_name: string | null; owner_country: string | null; registry: { name: string; status: string } | null; evOk: boolean; regOk: boolean; evidence: { url: string; quote: string; found: string | null; hasName: boolean; hasTax: boolean }[] };
const result = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8')) as { id: string; name: string; status: string; answers: Ans[] }[];

const read = (f: string) => YAML.parse(fs.readFileSync(f, 'utf8'));
const write = (f: string, o: unknown) => (dry ? null : fs.writeFileSync(f, YAML.stringify(o, { lineWidth: 0 })));
const coDir = path.join(DATA, 'companies');
const companies = fs.readdirSync(coDir).filter((f) => f.endsWith('.yaml')).map((f) => Company.parse(read(path.join(coDir, f))));
const byTax = new Map(companies.filter((c) => c.tax_id).map((c) => [c.tax_id!, c]));
const ids = new Set(companies.map((c) => c.id));

/** 公司簡稱：去掉組織型態字尾；外商分公司保留「台灣分公司」以外的主體 */
const shortName = (n: string) => {
  // 外商分公司：去掉「○○商」國別前綴與「台灣分公司」，例如 英屬百慕達商蓋世威國際有限公司台灣分公司 → 蓋世威國際
  const foreign = /分公司$/.test(n);
  let s = n.replace(/(台灣|臺灣)分公司$/, '');
  if (foreign) s = s.replace(/^.{1,8}?商(?!業|店|行)/, '');
  return s.replace(/(股份有限公司|有限公司|有限合夥)$/, '').trim();
};
function companyFor(taxId: string, regName: string): string {
  const have = byTax.get(taxId);
  if (have) return have.id;
  let id = shortName(regName).replace(/[\s/]+/g, '-');
  if (!id || ids.has(id)) id = `${id || 'co'}-${taxId}`;
  const c = Company.parse({
    id, name: regName, short_name: shortName(regName), tax_id: taxId, conglomerate: null,
    registry: { status: regStatus.get(taxId) ?? '未提供（g0v 查無登記現況）', checked_on: TODAY },
    sources: [{ url: `https://company.g0v.ronny.tw/api/show/${taxId}`, name: '經濟部商工登記（g0v 公司資料）', checked_on: TODAY, note: `登記名稱：${regNames.get(taxId) ?? regName}` }],
  });
  companies.push(c); byTax.set(taxId, c); ids.add(id);
  write(path.join(coDir, `${id}.yaml`), c);
  console.log(`  ＋ 新公司 ${id}（${regName}，${taxId}）`);
  return id;
}
const regStatus = new Map<string, string>();
const regNames = new Map<string, string>();

const agreeVal = <T>(xs: T[]) => (xs.length && xs.every((x) => JSON.stringify(x) === JSON.stringify(xs[0])) ? xs[0] : null);
let n = 0;
for (const r of result) {
  const c = confirm.find((x) => x.id === r.id);
  if (r.status !== 'auto' && !c) continue;
  if (c && c.tax_id == null) { console.log(`－ ${r.name}：確認查不到，略過`); continue; }
  const tax = c?.tax_id ?? r.answers[0].tax_id!;
  const used = r.answers.filter((a) => a.tax_id === tax && a.regOk);
  if (!used.length) { console.log(`⚠ ${r.name}：統編 ${tax} 沒有通過登記比對的查證結果，略過`); continue; }
  const evs = used.flatMap((a) => a.evidence.filter((e) => e.found && (e.hasName || e.hasTax) && !/g0v\.ronny\.tw|findbiz\.nat\.gov\.tw|twincn\.com|opengovtw\.com/.test(e.url)));
  if (!evs.length) { console.log(`⚠ ${r.name}：沒有驗證過的引述，略過`); continue; }
  regStatus.set(tax, used[0].registry!.status || '未提供（g0v 查無登記現況）');
  regNames.set(tax, used[0].registry!.name);
  const full = used.map((a) => a.company_name).find((n) => /分公司$/.test(n)) ?? used[0].registry!.name;
  const coId = companyFor(tax, full);
  const op = (c?.operation ?? agreeVal(used.map((a) => a.operation)) ?? agreeVal(r.answers.map((a) => a.operation))) as string | null;
  const ownerAgree = agreeVal(used.map((a) => (a.owner_name ? { name: a.owner_name, country: a.owner_country } : null)));
  const owner = c?.owner !== undefined ? c.owner : ownerAgree;
  const file = path.join(DATA, 'brands', `${r.id}.yaml`);
  const b = Brand.parse(read(file));
  const seen = new Set<string>();
  b.company = coId;
  b.operation = op && op !== 'unknown' ? (op as Brand['operation']) : null;
  b.owner = owner ?? null;
  b.company_sources = evs
    .filter((e) => !seen.has(e.url) && seen.add(e.url))
    .slice(0, 2)
    .map((e) => ({ url: e.url, name: hostOf(e.url), checked_on: TODAY, note: `原文：「${e.quote}」` }));
  write(file, b);
  n++;
  console.log(`✔ ${r.name} → ${coId}（${tax}）${b.operation ?? ''}${c ? '（人工確認）' : ''}`);
}
console.log(`\n寫入 ${n} 個品牌${dry ? '（試算，未寫檔）' : ''}`);
