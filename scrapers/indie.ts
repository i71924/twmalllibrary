// 獨立商場（2026-12 依使用者清單新增的 70 多館）共用的擷取入口：每個官網一個模組（scrapers/indie/<站>.ts）。
// 一站失敗不影響其他站，最後列出失敗的站並以非 0 結束（每週更新的健康檢查會還原沒寫入的商場）。
// 只跑某幾站：ONLY=globalmall,taipei101 npx tsx scrapers/indie.ts
import { run } from './lib/http.ts';
import { closeBrowser } from './lib/browser.ts';
import { loadBrandIndex, type BrandIndex } from './lib/store.ts';

export type Site = { hosts: string[]; scrape: (idx: BrandIndex) => Promise<void>; browser?: boolean };

const SITES: Record<string, () => Promise<{ default: Site }>> = {
  globalmall: () => import('./indie/globalmall.ts'),
  qsquare: () => import('./indie/qsquare.ts'),
  metrowalk: () => import('./indie/metrowalk.ts'),
  taimall: () => import('./indie/taimall.ts'),
  att4fun: () => import('./indie/att4fun.ts'),
  dcc: () => import('./indie/dcc.ts'),
  jmall: () => import('./indie/jmall.ts'),
  noke: () => import('./indie/noke.ts'),
  msquare: () => import('./indie/msquare.ts'),
  tigercity: () => import('./indie/tigercity.ts'),
  taipeimall: () => import('./indie/taipeimall.ts'),
  parklanes: () => import('./indie/parklanes.ts'),
  'dols-talee': () => import('./indie/dols-talee.ts'),
  niceplaza: () => import('./indie/niceplaza.ts'),
  iplaza: () => import('./indie/iplaza.ts'),
  jindong: () => import('./indie/jindong.ts'),
  eskymall: () => import('./indie/eskymall.ts'),
  lunaplaza: () => import('./indie/lunaplaza.ts'),
  lihpao: () => import('./indie/lihpao.ts'),
  focus: () => import('./indie/focus.ts'),
  dayeh: () => import('./indie/dayeh.ts'),
  edamall: () => import('./indie/edamall.ts'),
  syntrend: () => import('./indie/syntrend.ts'),
  jcpark: () => import('./indie/jcpark.ts'),
  ifg: () => import('./indie/ifg.ts'),
  chungyo: () => import('./indie/chungyo.ts'),
  pacific: () => import('./indie/pacific.ts'),
  tonlin: () => import('./indie/tonlin.ts'),
  honhui: () => import('./indie/honhui.ts'),
  yuloncity: () => import('./indie/yuloncity.ts'),
  taipei101: () => import('./indie/taipei101.ts'),
  focus13: () => import('./indie/focus13.ts'),
  bellavita: () => import('./indie/bellavita.ts'),
  's-outlet': () => import('./indie/s-outlet.ts'),
  hayashi: () => import('./indie/hayashi.ts'),
  '6plaza': () => import('./indie/6plaza.ts'),
  'ss-plaza': () => import('./indie/ss-plaza.ts'),
  bigcity: () => import('./indie/bigcity.ts'),
  daliart: () => import('./indie/daliart.ts'),
  sanzaru: () => import('./indie/sanzaru.ts'),
  mld: () => import('./indie/mld.ts'),
  huashan: () => import('./indie/huashan.ts'),
  asehome: () => import('./indie/asehome.ts'),
  grove: () => import('./indie/grove.ts'),
  g11: () => import('./indie/g11.ts'),
  jingguan: () => import('./indie/jingguan.ts'),
  newparadiso: () => import('./indie/newparadiso.ts'),
  mofan: () => import('./indie/mofan.ts'),
  chunplace: () => import('./indie/chunplace.ts'),
  beyond: () => import('./indie/beyond.ts'),
  'qsquare-xbt': () => import('./indie/qsquare-xbt.ts'),
  'shine-square': () => import('./indie/shine-square.ts'),
  edora: () => import('./indie/edora.ts'),
};

run(async () => {
  const only = process.env.ONLY?.split(',');
  const idx = loadBrandIndex();
  const failed: string[] = [];
  for (const [name, load] of Object.entries(SITES)) {
    if (only && !only.includes(name)) continue;
    try {
      await (await load()).default.scrape(idx);
    } catch (e) {
      console.error(`✗ ${name}：${(e as Error).message}`);
      failed.push(name);
    }
  }
  await closeBrowser();
  if (failed.length) {
    console.error(`失敗：${failed.join('、')}`);
    process.exitCode = 1;
  }
});
