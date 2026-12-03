// weekly-ai.sh 的一步：依代填判例填好 raw/ai/review.yaml 的 decision，並輸出週更 PR 裡「新品牌分類」那一段（Markdown）。
// 判例（CLAUDE.md「代填判例」）：
//   - 兩個查證者選一樣、至少一個不是 low（有證據）→ 照填（ai-review 已預填）
//   - 兩個都只是推測（都是 low）→ skip，列為查不到
//   - 意見不一致 → skip，列進「需要看」等人決定
// 用法：npx tsx scripts/weekly-ai-summary.ts <批次資料夾>  （輸出到 stdout）
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import type { ReviewItem } from './ai-review.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const batch = process.argv[2];
const reviewFile = path.join(ROOT, 'raw/ai/review.yaml');
const doc = YAML.parseDocument(fs.readFileSync(reviewFile, 'utf8'));
const items = (doc.toJS() ?? []) as ReviewItem[];

const brandsInBatch = new Set(fs.readFileSync(path.join(ROOT, batch, 'brands.txt'), 'utf8').split('\n').filter(Boolean));
const confidences = (it: ReviewItem) => Object.values(it.ai).map((t) => t.match(/，(high|medium|low)/)?.[1] ?? 'low');

const filled: string[] = [];
const unknown: string[] = [];
const disputed: string[] = [];
const seq = doc.contents as YAML.YAMLSeq<YAML.YAMLMap>;
seq.items.forEach((node, i) => {
  const it = items[i];
  if (!brandsInBatch.has(it.brand)) return; // 舊批次留下的項目不動
  const conf = confidences(it);
  if (it.decision && conf.some((c) => c !== 'low')) {
    filled.push(`${it.name} → \`${it.decision}\``);
  } else if (it.decision || Object.values(it.ai).every((t) => t.startsWith('查不到'))) {
    node.set('decision', 'skip');
    unknown.push(it.name);
  } else {
    node.set('decision', 'skip');
    disputed.push(`- 👀 新品牌 **${it.name}** 分類意見不一：${Object.entries(it.ai).map(([k, v]) => `${k}「${v.slice(0, 40)}」`).join('；')}`);
  }
});
fs.writeFileSync(reviewFile, doc.toString());

// 自動通過的數量（最新的驗證結果）
const verifyDir = path.join(ROOT, 'raw/ai-verify');
const latest = fs.readdirSync(verifyDir).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().pop()!;
const result = JSON.parse(fs.readFileSync(path.join(verifyDir, latest, 'result.json'), 'utf8')) as {
  decisions: { status: string; target: string; label: string; field: string; opinions: { value: unknown }[] }[];
};
const accepted = result.decisions.filter((d) => d.status === 'accepted' && brandsInBatch.has(d.target) && d.field === 'category');

console.log(
  [
    `<details><summary>🤖 本週新品牌分類：自動通過 ${accepted.length}、照判例代填 ${filled.length}、查不到 ${unknown.length}、需要看 ${disputed.length}</summary>`,
    '',
    `兩個 Claude 各自查證、原文比對過官網（批次 \`${path.basename(batch)}\`）。`,
    '',
    accepted.length ? `**自動通過**：${accepted.map((d) => `${d.label} → \`${d.opinions[0]?.value}\``).join('、')}` : '',
    filled.length ? `**兩個查證者一致（信心不夠高），照判例寫入**：${filled.join('、')}` : '',
    unknown.length ? `**查不到證據，先不分類**：${unknown.join('、')}` : '',
    '',
    '</details>',
    '',
    ...disputed,
  ]
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n'),
);
