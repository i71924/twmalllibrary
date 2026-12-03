// 「一週一個週更 PR」：所有組別寫進同一個分支 weekly/<本週日>，PR 說明由各組報告彙整而成。
// 用法：
//   npx tsx scripts/weekly-pr.ts branch                      → 印出本週分支名稱（本週的 PR 已合併過，就用 -2、-3…）
//   npx tsx scripts/weekly-pr.ts publish <報告.md>           → 把一組的報告（同名 .json 為摘要）寫進本週 PR，重算標題與總表
//   npx tsx scripts/weekly-pr.ts section <名稱> <內容.md>     → 加入／取代一段非組別的內容（例如 AI 分類結果）
//   npx tsx scripts/weekly-pr.ts status                      → 印出本週 PR 裡各組的摘要（JSON），給 week-status.ts 用
// 環境變數 WEEK_BRANCH 可指定分支（測試用）。
// PR 說明裡每段用 <!-- group:<組別> --> … <!-- /group:<組別> --> 包起來，摘要以 base64 JSON 藏在註解裡，重跑時整段取代。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { JOBS } from './lib/jobs.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const sh = (cmd: string, args: string[]) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8' }).trim();
const gh = (...args: string[]) => sh('gh', args);
const MAX_BODY = 60_000; // GitHub PR 說明上限 65,536 字

type Summary = {
  group: string;
  title: string;
  date: string;
  changed: boolean;
  problem: boolean;
  counts: { added: number; renamed: number; moved: number; closed: number; pending: number };
  review: string[];
  newBrands: string[];
};
type Section = { key: string; summary?: Summary; md: string };

/** 本週日（台灣時間）的日期 */
export function weekStart(now = Date.now()) {
  const tpe = new Date(now + 8 * 3600_000);
  tpe.setUTCDate(tpe.getUTCDate() - tpe.getUTCDay());
  return tpe.toISOString().slice(0, 10);
}

function weekBranch() {
  if (process.env.WEEK_BRANCH) return process.env.WEEK_BRANCH;
  const base = `weekly/${weekStart()}`;
  // 本週的 PR 已經合併過（例如週中先合併了一次），之後的補跑開新的分支
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base}-${n}`;
    const merged = JSON.parse(gh('pr', 'list', '--state', 'merged', '--head', name, '--json', 'number'));
    if (!merged.length) return name;
  }
}

const openPr = (branch: string) => {
  const list = JSON.parse(gh('pr', 'list', '--state', 'open', '--head', branch, '--json', 'number,body,url')) as { number: number; body: string; url: string }[];
  return list[0] ?? null;
};

const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64');
const dec = (s: string) => JSON.parse(Buffer.from(s, 'base64').toString('utf8'));

function parse(body: string): Section[] {
  const out: Section[] = [];
  for (const m of body.matchAll(/<!-- (group|section):([^ ]+) -->\n([\s\S]*?)\n<!-- \/\1:\2 -->/g)) {
    const data = m[3].match(/<!-- data:([A-Za-z0-9+/=]+) -->/);
    out.push({ key: `${m[1]}:${m[2]}`, summary: data ? dec(data[1]) : undefined, md: m[3] });
  }
  return out;
}

const n = (s: Summary[], k: keyof Summary['counts']) => s.reduce((a, x) => a + x.counts[k], 0);

function render(branch: string, sections: Section[]) {
  const groups = Object.keys(JOBS)
    .map((g) => sections.find((s) => s.key === `group:${g}`))
    .filter((s): s is Section => !!s?.summary);
  const sums = groups.map((s) => s.summary!);
  const extras = sections.filter((s) => s.key.startsWith('section:'));
  const review = [
    ...sums.flatMap((s) => s.review.map((r) => r.replace(/^- /, `- 〔${s.title}〕`))),
    ...extras.flatMap((s) => [...s.md.matchAll(/^- 👀 .*$/gm)].map((m) => m[0].replace('👀 ', ''))),
  ];
  const missing = Object.entries(JOBS).filter(([g]) => !groups.some((s) => s.key === `group:${g}`));
  const week = branch.replace(/^weekly\//, '');
  const title =
    `[週更] ${week} 週：${groups.length}/${Object.keys(JOBS).length} 組` +
    `・新進 ${n(sums, 'added')}／改名 ${n(sums, 'renamed')}／移櫃 ${n(sums, 'moved')}／撤櫃 ${n(sums, 'closed')}` +
    (review.length ? `／👀 ${review.length}` : '／✅');
  const icon = (s: Summary) => (s.problem ? '⚠' : s.review.length ? '👀' : '✅');
  const head = [
    `## 每週更新：${week} 週`,
    ``,
    review.length
      ? `### 👀 需要看（${review.length}）\n\n${review.join('\n')}`
      : `### ✅ 沒有需要人工確認的項目\n\n健康檢查都通過、撤櫃比例正常、新品牌沒有疑似重複，可以直接合併。`,
    ``,
    `| 組別 | 狀態 | 新進 | 改名 | 移櫃 | 撤櫃 | 待確認 | 更新日 |`,
    `|---|:-:|---:|---:|---:|---:|---:|---|`,
    ...sums.map((s) => `| ${s.title} | ${icon(s)} | ${s.counts.added} | ${s.counts.renamed} | ${s.counts.moved} | ${s.counts.closed} | ${s.counts.pending} | ${s.date} |`),
    ...missing.map(([, j]) => `| ${j.title} | ⏳ | | | | | | 還沒跑 |`),
    ``,
    `各組的完整報告在下面（點開看）。`,
  ].join('\n');
  const wrap = (s: Section) => `<!-- ${s.key.replace(':', ':')} -->\n${s.md}\n<!-- /${s.key} -->`;
  let body = [head, ...extras.map(wrap), ...groups.map(wrap), '', '🤖 每週自動更新（scripts/weekly-pr.ts 彙整）'].join('\n\n');
  // 太長時，各組報告只留摘要列（完整報告在執行紀錄裡）
  if (body.length > MAX_BODY) {
    const short = groups.map((s) => {
      const x = s.summary!;
      const md = `<!-- data:${enc(x)} -->\n<details><summary>${x.title}（報告太長，只留摘要）</summary>\n\n新品牌：${x.newBrands.join('、') || '無'}\n\n</details>`;
      return wrap({ ...s, md });
    });
    body = [head, ...extras.map(wrap), ...short].join('\n\n');
  }
  return { title, body };
}

function upsert(branch: string, key: string, md: string) {
  const pr = openPr(branch);
  const sections = pr ? parse(pr.body) : [];
  const i = sections.findIndex((s) => s.key === key);
  const summary = key.startsWith('group:') ? dec(md.match(/<!-- data:([A-Za-z0-9+/=]+) -->/)![1]) : undefined;
  const sec = { key, summary, md };
  if (i >= 0) sections[i] = sec;
  else sections.push(sec);
  const { title, body } = render(branch, sections);
  const file = path.join(ROOT, 'raw', 'weekly-pr-body.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
  if (pr) {
    gh('pr', 'edit', String(pr.number), '--title', title, '--body-file', file);
    console.log(`已更新 PR：${pr.url}`);
  } else {
    try {
      gh('label', 'create', 'weekly-update', '--color', 'FDE9E1', '--description', '每週自動更新', '--force');
    } catch {}
    const url = gh('pr', 'create', '--base', 'main', '--head', branch, '--title', title, '--body-file', file, '--label', 'weekly-update');
    console.log(`已開 PR：${url}`);
  }
  // 舊做法（一組一個 PR、分支 weekly/<日期>-<組別>）留下來還開著的，本週 PR 已包含最新資料，收掉
  const legacy = JSON.parse(gh('pr', 'list', '--state', 'open', '--label', 'weekly-update', '--limit', '100', '--json', 'number,headRefName')) as {
    number: number;
    headRefName: string;
  }[];
  for (const p of legacy)
    if (p.headRefName !== branch && /^weekly\/\d{4}-\d{2}-\d{2}-[a-z]+$/.test(p.headRefName) && Object.keys(JOBS).includes(p.headRefName.split('-').pop()!)) {
      gh('pr', 'close', String(p.number), '--delete-branch', '--comment', `改成一週一個 PR，已併入 ${branch}。`);
      console.log(`已關閉舊的分組 PR #${p.number}`);
    }
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'branch') {
  console.log(weekBranch());
} else if (cmd === 'publish') {
  const mdFile = rest[0];
  const s = JSON.parse(fs.readFileSync(mdFile.replace(/\.md$/, '.json'), 'utf8')) as Summary;
  const report = fs.readFileSync(mdFile, 'utf8');
  const icon = s.problem ? '⚠' : s.review.length ? '👀' : '✅';
  const md = `<!-- data:${enc(s)} -->\n<details><summary>${icon} ${s.title}：新進 ${s.counts.added}／改名 ${s.counts.renamed}／移櫃 ${s.counts.moved}／撤櫃 ${s.counts.closed}（${s.date}）</summary>\n\n${report.replace(/^## .*\n/, '')}\n\n</details>`;
  upsert(process.env.WEEK_BRANCH ?? sh('git', ['branch', '--show-current']), `group:${s.group}`, md);
} else if (cmd === 'section') {
  const [name, file] = rest;
  upsert(process.env.WEEK_BRANCH ?? sh('git', ['branch', '--show-current']), `section:${name}`, fs.readFileSync(file, 'utf8').trim());
} else if (cmd === 'status') {
  const pr = openPr(weekBranch());
  console.log(JSON.stringify(pr ? parse(pr.body).filter((s) => s.summary).map((s) => s.summary) : []));
} else {
  console.error('用法：weekly-pr.ts branch | publish <報告.md> | section <名稱> <內容.md> | status');
  process.exit(2);
}
