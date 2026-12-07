// 檢查每個櫃位的 brands 都有對應的品牌檔。有問題時列出並以 exit 1 結束。
// 週更提交前呼叫（scripts/weekly-run.sh）：2026-12-06 兩個同步同時在排程 clone 裡跑，
// 一組把另一組寫到一半的商場檔提交進去，櫃位指到沒有建檔的品牌。執行鎖（sync.sh）已防止同時跑，這裡再擋一次。
// 用法：npx tsx scripts/check-refs.ts
import { loadBrands, loadMalls } from './lib/brands.ts';

const brands = loadBrands();
const bad: string[] = [];
for (const { m } of loadMalls())
  for (const b of m.buildings)
    for (const f of b.floors)
      for (const u of f.units) for (const id of u.brands) if (!brands.has(id)) bad.push(`${m.id} ${u.uid}（${u.name_raw}）→ ${id}`);
if (bad.length) {
  console.log(`⚠ ${bad.length} 個櫃位指向不存在的品牌：`);
  for (const x of bad) console.log(`  ${x}`);
  process.exit(1);
}
console.log('櫃位的品牌參照都正常');
