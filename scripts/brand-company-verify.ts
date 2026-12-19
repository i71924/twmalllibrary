// 驗證「品牌的台灣經營公司」查證結果（docs/BRAND-COMPANY.md）。
// 用法：npx tsx scripts/brand-company-verify.ts <資料夾>（內含 brands.json 與查證者的 claude.json、claude-2.json）
// 不信任 AI 的說法，只信：
//   1. 引述原文逐字出現在網頁上，而且引述裡有公司名稱或統編
//   2. 統編拿去經濟部商工登記（g0v 公司資料 API）查得到，登記名稱和 AI 給的公司名稱相同，而且仍在營業
//   3. 兩個查證者給的統編一致
// 三項都成立、兩位都不是 low → 自動通過；其他列入人工確認。結果寫到 <資料夾>/result.json 與 review.md。
import fs from 'node:fs';
import path from 'node:path';
import { findQuote, getPage, norm, unsafeUrl } from './lib/evidence.ts';
import { sleep } from '../scrapers/lib/http.ts';

type Ev = { url: string; quote: string };
type Answer = {
  id: string; company_name: string | null; tax_id: string | null; operation: string; owner_name: string | null; owner_country: string | null;
  evidence: Ev[]; confidence: 'high' | 'medium' | 'low'; note?: string;
};
export type Registry = { tax_id: string; name: string; status: string; branchOf?: string } | null;

const dir = process.argv[2];
if (!dir) throw new Error('用法：npx tsx scripts/brand-company-verify.ts <資料夾>');
const brands = JSON.parse(fs.readFileSync(path.join(dir, 'brands.json'), 'utf8')) as { id: string; name: string; units: number }[];
const files = fs.readdirSync(dir).filter((f) => /^claude(-\d+)?\.json$/.test(f));
const answers = files.map((f) => ({ src: f, list: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Answer[] }));

// ---------- 商工登記 ----------
const regCache = new Map<string, Registry>();
/** g0v 公司資料 API：公司、外商分公司、行號都可能；回傳登記名稱與現況 */
export async function registry(taxId: string): Promise<Registry> {
  if (regCache.has(taxId)) return regCache.get(taxId)!;
  await sleep(600);
  let r: Registry = null;
  try {
    const res = await fetch(`https://company.g0v.ronny.tw/api/show/${taxId}`, { signal: AbortSignal.timeout(20000) });
    const d = ((await res.json()) as { data?: Record<string, unknown> }).data;
    if (d) {
      const name = (d['公司名稱'] ?? d['分公司名稱'] ?? d['商業名稱'] ?? (d['財政部'] as Record<string, string> | undefined)?.['營業人名稱'] ?? '') as string;
      const status = (d['登記現況'] ?? d['分公司狀態'] ?? d['現況'] ?? '') as string;
      const branchOf = (d['總公司名稱'] as string | undefined) ?? undefined;
      r = { tax_id: taxId, name: Array.isArray(name) ? name[0] : name, status, branchOf };
    }
  } catch { r = null; }
  regCache.set(taxId, r);
  return r;
}
const ALIVE = /核准設立|核准認許|核准登記|核准報備|^$/; // 外商分公司是「核准登記」 // 空字串：API 沒給現況（例如只有財政部資料）
const REGISTRY_HOST = /g0v\.ronny\.tw|findbiz\.nat\.gov\.tw|twincn\.com|opengovtw\.com/;
// 外商分公司在 g0v 的登記名稱常不含「台灣分公司」：比對時兩邊都去掉這個字尾
const baseName = (s: string) => norm(s).replace(/(在)?台灣分公司$/, '');
const sameName = (a: string, b: string) => baseName(a) === baseName(b);

type EvCheck = Ev & { found: 'visible' | 'source' | null; hasName: boolean; hasTax: boolean; error?: string };
async function checkEv(a: Answer): Promise<EvCheck[]> {
  const out: EvCheck[] = [];
  for (const e of a.evidence ?? []) {
    const bad = unsafeUrl(e.url);
    if (bad) { out.push({ ...e, found: null, hasName: false, hasTax: false, error: bad }); continue; }
    const page = await getPage(e.url, { browser: true, refresh: false, needle: norm(e.quote).slice(0, 12) });
    const found = page.ok ? findQuote(page, e.quote) : null;
    const q = norm(e.quote);
    // 引述要講到公司：含公司全名（或去掉「股份有限公司」等字尾的主體），或含統編
    const core = norm((a.company_name ?? '').replace(/(股份)?有限公司.*$/, ''));
    out.push({
      ...e, found,
      hasName: !!a.company_name && (q.includes(norm(a.company_name)) || (core.length >= 2 && q.includes(core))),
      hasTax: !!a.tax_id && q.includes(a.tax_id),
      error: page.ok ? undefined : String(page.status),
    });
  }
  return out;
}

const result: Record<string, unknown>[] = [];
for (const b of brands) {
  const per = [];
  for (const { src, list } of answers) {
    const a = list.find((x) => x.id === b.id);
    if (!a) { per.push({ src, missing: true }); continue; }
    const tax = a.tax_id && /^\d{8}$/.test(a.tax_id) ? a.tax_id : null;
    const reg = tax ? await registry(tax) : null;
    const ev = await checkEv(a);
    // 商工登記頁只能證明公司存在，不能證明「這個品牌由它經營」：至少要一筆非登記網站的引述
    const evOk = ev.some((e) => e.found && (e.hasName || e.hasTax) && !REGISTRY_HOST.test(e.url));
    const regOk = !!reg && !!a.company_name && sameName(reg.name, a.company_name) && ALIVE.test(reg.status);
    per.push({ src, ...a, tax_id: tax, registry: reg, evidence: ev, evOk, regOk });
  }
  const got = per.filter((p) => !('missing' in p)) as (Answer & { src: string; registry: Registry; evOk: boolean; regOk: boolean; evidence: EvCheck[] })[];
  const taxes = new Set(got.map((p) => p.tax_id));
  const agree = got.length >= 2 && taxes.size === 1 && !taxes.has(null);
  // 自動通過：兩位統編一致、登記名稱相符，且至少一位有程式驗證過的品牌方原文（那位信心不是 low）
  const ok = agree && got.every((p) => p.regOk) && got.some((p) => p.evOk && p.confidence !== 'low');
  // 只有一位找到、另一位查無（不是給了不同答案）：列「單一查證」，人工確認時優先看
  const single = !agree && got.filter((p) => p.tax_id).length === 1 && got.some((p) => p.evOk && p.regOk);
  const reasons: string[] = [];
  if (got.length < 2) reasons.push('查證者不足兩位');
  else if (!agree) reasons.push(taxes.has(null) ? '有查證者沒找到統編' : '兩位的統編不同');
  for (const p of got) {
    if (!p.evOk) reasons.push(`${p.src}：沒有品牌方頁面的引述（引述不在網頁上、沒提到公司，或只有登記資料）`);
    if (p.tax_id && !p.regOk) reasons.push(`${p.src}：登記名稱「${p.registry?.name ?? '查無'}」${p.registry?.status ? `（${p.registry.status}）` : ''}與「${p.company_name}」不符或已停業`);
    if (p.confidence === 'low') reasons.push(`${p.src}：信心 low`);
  }
  const ops = new Set(got.map((p) => p.operation));
  result.push({ id: b.id, name: b.name, units: b.units, status: ok ? 'auto' : single ? 'single' : 'review', reasons, operationAgree: ops.size === 1, answers: per });
  console.log(`${ok ? '✅' : single ? '☝️' : '👀'} ${b.name}　${got.map((p) => `${p.company_name ?? '—'}(${p.tax_id ?? '無統編'})`).join(' ／ ')}${reasons.length ? '　' + reasons.join('；') : ''}`);
}
fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(result, null, 1));
const auto = result.filter((r) => r.status === 'auto');
console.log(`\n自動通過 ${auto.length}／${result.length}，單一查證 ${result.filter((r) => r.status === 'single').length}`);
process.exit(0); // 瀏覽器備援可能留著連線，明確結束
