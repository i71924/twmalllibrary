// 手動把品牌掛到主品牌、或取消（P0-1）。會寫進 data/brand-changes.yaml（網站「品牌歸戶紀錄」頁公開）。
// 用法：
//   npx tsx scripts/brand-parent.ts <子品牌 id> <主品牌 id> [--note 說明]   掛主品牌
//   npx tsx scripts/brand-parent.ts <子品牌 id> --none [--note 說明]        取消（變回獨立品牌）
// 合併重複品牌用 scripts/merge-brands.ts／ai-apply --confirm；櫃位誤掛用 scripts/split-brand.ts。
import { Brand } from '../src/lib/schema.ts';
import { loadBrands, logBrandChanges, writeYaml } from './lib/brands.ts';

const argv = process.argv.slice(2);
const noteAt = argv.indexOf('--note');
const note = noteAt >= 0 ? argv[noteAt + 1] : undefined;
const [child, to] = argv.filter((a, i) => !a.startsWith('--') && i !== noteAt + 1);
const none = argv.includes('--none');
const brands = loadBrands();
const c = brands.get(child);
if (!c || (!none && !to)) {
  console.error('用法：npx tsx scripts/brand-parent.ts <子品牌 id> <主品牌 id>|--none [--note 說明]');
  process.exit(1);
}
if (!none) {
  const p = brands.get(to);
  if (!p) throw new Error(`找不到主品牌 ${to}`);
  if (p.b.parent) throw new Error(`${to} 本身是 ${p.b.parent} 的子品牌，只能掛一層：請改掛 ${p.b.parent}`);
  if ([...brands.values()].some((e) => e.b.parent === child)) throw new Error(`${child} 底下還有子品牌，不能再當子品牌`);
}
const before = c.b.parent;
c.b.parent = none ? null : to;
writeYaml(c.file, Brand.parse(c.b));
logBrandChanges([{ action: none ? 'unparent' : 'parent', from: child, to: none ? before : to, ...(note ? { note } : {}) }], 'brand-parent（人工）');
console.log(none ? `${c.b.name} 已取消主品牌（原本 ${before}）` : `${c.b.name} → 主品牌 ${brands.get(to)!.b.name}`);
