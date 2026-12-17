// 來源標示（P2-17）：全站統一「來源名稱 ↗（查閱 YYYY-MM-DD）：原文或說明」。
// 來源名稱沒寫時依網域推得；查不到名稱就顯示網域，不硬湊。
import type { SourceRef } from './schema';

const NAMES: [RegExp, string][] = [
  [/company\.g0v\.ronny\.tw$/, 'g0v 台灣公司資料（經濟部商工登記）'],
  [/(^|\.)wikipedia\.org$/, '維基百科'],
  [/(^|\.)ctee\.com\.tw$/, '工商時報'],
  [/(^|\.)ltn\.com\.tw$/, '自由時報'],
  [/(^|\.)udn\.com$/, '聯合新聞網'],
  [/(^|\.)cna\.com\.tw$/, '中央社'],
  [/(^|\.)chinatimes\.com$/, '中時新聞網'],
  [/(^|\.)setn\.com$/, '三立新聞網'],
  [/(^|\.)ettoday\.net$/, 'ETtoday'],
  [/(^|\.)businessweekly\.com\.tw$/, '商業周刊'],
  [/(^|\.)cardu\.com\.tw$/, '卡優新聞網'],
  [/(^|\.)marieclaire\.com\.tw$/, 'Marie Claire'],
  [/(^|\.)thenewslens\.com$/, '關鍵評論網'],
  [/(^|\.)gov\.tw$/, '政府網站'],
];

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

/** 來源名稱：有寫用寫的；否則看網域；和商場官網同網域就叫「商場官網」 */
export function sourceName(s: SourceRef, officialUrls: (string | null | undefined)[] = []) {
  if (s.name) return s.name;
  if (!s.url) return '來源';
  const h = host(s.url);
  if (officialUrls.some((u) => u && host(u) === h)) return '商場官網';
  return NAMES.find(([re]) => re.test(h))?.[1] ?? h;
}
