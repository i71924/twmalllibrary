// 建置後執行：把 data/redirects.yaml（品牌、商場合併的舊 id → 新 id）轉成 dist/_redirects，
// Cloudflare 會對舊網址回 301 轉到保留的頁面。新 id 不存在（之後又被刪掉）的略過。
// Cloudflare 的 _redirects 有 2,000 條靜態規則上限，超過時印警告並截斷。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

const ROOT = process.cwd();
const src = path.join(ROOT, 'data/redirects.yaml');
const out = path.join(ROOT, 'dist/_redirects');
const doc = fs.existsSync(src) ? (YAML.parse(fs.readFileSync(src, 'utf8')) ?? {}) : {};
// brands：品牌合併；malls：商場合併（例如園區名稱併入實際的館，見 docs/ENTITY.md）
const rules = (kind: 'brands' | 'malls') => {
  const map = (doc[kind] ?? {}) as Record<string, string>;
  const exists = (id: string) => fs.existsSync(path.join(ROOT, 'data', kind, `${id}.yaml`));
  const enc = (id: string) => encodeURI(`/${kind}/${id}/`);
  return Object.entries(map)
    .filter(([from, to]) => !exists(from) && exists(to))
    .map(([from, to]) => `${enc(from)} ${enc(to)} 301`);
};
const mallLines = rules('malls');
const lines = [...mallLines, ...rules('brands')];
const LIMIT = 2000;
if (lines.length > LIMIT) console.warn(`⚠ 轉址 ${lines.length} 條，超過 Cloudflare 上限 ${LIMIT}，只保留前 ${LIMIT} 條`);
fs.writeFileSync(out, lines.slice(0, LIMIT).join('\n') + '\n');
console.log(`_redirects：${Math.min(lines.length, LIMIT)} 個舊網址轉址（商場 ${mallLines.length}、品牌 ${lines.length - mallLines.length}）`);
