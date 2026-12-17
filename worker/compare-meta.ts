// 比較頁分享預覽的文字（P2-15）：純函式，方便在本機測試（Worker 的 HTMLRewriter 本機跑不了）。
export type Names = Record<string, [string, number]>;
const SITE = '台灣商場一站查';

/** 依網址的 a～d 參數產生預覽標題、描述與代表圖；沒有兩個以上有效商場就回 null（用頁面原本的預覽） */
export function compareMeta(params: URLSearchParams, names: Names) {
  const ids = ['a', 'b', 'c', 'd'].map((k) => params.get(k)).filter((id): id is string => !!id && id in names);
  const uniq = [...new Set(ids)];
  if (uniq.length < 2) return null;
  const ms = uniq.map((id) => ({ id, name: names[id][0], units: names[id][1] }));
  const title = `${ms.map((m) => m.name).join(' vs ')}｜商場比較｜${SITE}`;
  const description = `並排比較 ${ms.map((m) => `${m.name}（${m.units.toLocaleString('en-US')} 櫃）`).join('、')}的櫃位數、業種組成、共同與獨有品牌。`;
  return { title, description, image: `/og/${ms[0].id}.png` };
}
