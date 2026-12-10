// 本週每組的更新狀態：哪幾組還需要（在本機）補跑。
// 「本週」從台灣時間週日 00:00 起算。一組算完成，只要符合其一：
//   1. 已合併：這組所有營業中商場的 last_checked 都在本週
//   2. 待審：本週的週更 PR（分支 weekly/<本週日>，見 scripts/weekly-pr.ts）已有這組的報告，且沒有 ⚠
//   3. 今天已跑過：報告有 ⚠ 的組別一天只重跑一次。獨立商場的環球（人機驗證）、ATT 4 FUN（憑證過期）
//      每次都會失敗，不限制的話排程每小時都會重跑整組、重複打擾所有商場官網
// 用法：npx tsx scripts/week-status.ts [--auto] [--json] [--table]
//   --auto：排程自動補跑用。週日 05:00 前（雲端 02:00 才開跑）一律不回報，避免和雲端重複
//   輸出：需要補跑的組別，以空白分隔（沒有就輸出空字串）
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { Mall } from '../src/lib/schema.ts';
import { JOBS } from './lib/jobs.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const CLOUD_GRACE_HOURS = 5; // 週日 05:00 前不補跑

// 台灣時間的現在，與本週日的日期
const nowTpe = new Date(Date.now() + 8 * 3600_000);
const sunday = new Date(nowTpe);
sunday.setUTCDate(nowTpe.getUTCDate() - nowTpe.getUTCDay());
const weekStart = sunday.toISOString().slice(0, 10);
const hoursIntoWeek = (nowTpe.getTime() - Date.parse(`${weekStart}T00:00:00Z`)) / 3600_000;

const malls = fs
  .readdirSync(path.join(ROOT, 'data/malls'))
  .map((f) => Mall.parse(YAML.parse(fs.readFileSync(path.join(ROOT, 'data/malls', f), 'utf8'))))
  .filter((m) => m.status === 'open');

// 本週 PR 裡各組的摘要（一週一個 PR）
const inPr: { group: string; problem: boolean; date?: string }[] = JSON.parse(
  execFileSync('npx', ['tsx', 'scripts/weekly-pr.ts', 'status'], { cwd: ROOT, encoding: 'utf8' }),
);
const prUrl = (() => {
  try {
    const branch = execFileSync('npx', ['tsx', 'scripts/weekly-pr.ts', 'branch'], { cwd: ROOT, encoding: 'utf8' }).trim();
    return execFileSync('gh', ['pr', 'view', branch, '--json', 'url', '-q', '.url'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
})();

const status = Object.entries(JOBS).map(([group, job]) => {
  const own = malls.filter((m) => job.hosts.includes(new URL(m.meta.source_url).host));
  const merged = own.length > 0 && own.every((m) => m.meta.last_checked >= weekStart);
  const todayTpe = nowTpe.toISOString().slice(0, 10);
  const pr = inPr.find((s) => s.group === group && (!s.problem || s.date === todayTpe)) ? prUrl : null;
  const state = merged ? '已合併' : pr ? '待審 PR' : '未完成';
  return { group, title: job.title, state, url: pr, need: !merged && !pr };
});

if (process.argv.includes('--table')) {
  const icon: Record<string, string> = { 已合併: '✅', '待審 PR': '📝', 未完成: '⏳' };
  console.log(`本週（${weekStart} 起）各組狀態：`);
  for (const s of status) console.log(`  ${icon[s.state]} ${s.state.padEnd(5, '　')} ${s.title}${s.url ? `  ${s.url}` : ''}`);
} else if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ weekStart, status }, null, 2));
} else if (process.argv.includes('--auto') && hoursIntoWeek < CLOUD_GRACE_HOURS) {
  console.log('');
} else {
  console.log(status.filter((s) => s.need).map((s) => s.group).join(' '));
}
