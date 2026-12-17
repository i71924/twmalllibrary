// 站內搜尋的比對規則（P0-6）：首頁搜尋框和品牌總覽共用，瀏覽器與建置時都能執行（不要在這裡 import data.ts）。
// 原則：名稱或別名完全相同 > 開頭相同 > 包含整串 > 每個詞都包含（不分順序，「復興SOGO」＝「SOGO復興」）。
// 只比對名稱、別名（商場另比對縣市、行政區、集團），不比對頁面內容，所以不會出現介面文字或無關商場。

/** 正規化：全半形、大小寫、去重音、臺→台、去掉空白和標點 */
export function norm(x: string | null | undefined) {
  return (x ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .normalize('NFC')
    .replace(/臺/g, '台')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** 把查詢拆成詞：空白分開，中文和英數字也分開（「復興SOGO」→ 復興、sogo） */
export function tokens(q: string) {
  return q
    .split(/\s+/)
    .flatMap((p) => norm(p).match(/[a-z0-9]+|[^a-z0-9]+/g) ?? [])
    .filter(Boolean);
}

/** 中文長詞再切成兩字一組，「信義微風」→ 信義、微風（找得到「微風信義」） */
const pairs = (t: string) => (/^[a-z0-9]+$/.test(t) || t.length < 4 ? [t] : t.match(/../g)!.concat(t.length % 2 ? [t.slice(-2)] : []));

export type Entry = {
  /** 名稱與別名（已正規化），第一個是主要名稱 */
  keys: string[];
  /** 次要比對：縣市、行政區、集團（已正規化） */
  extra?: string;
};

/** 比對分數，0＝不符合 */
export function score(e: Entry, q: string, toks = tokens(q)) {
  const qn = norm(q);
  if (!qn) return 0;
  let best = 0;
  for (const k of e.keys) {
    if (!k) continue;
    if (k === qn) return 100;
    if (k.startsWith(qn)) best = Math.max(best, 80);
    else if (k.includes(qn)) best = Math.max(best, 60);
    else if (k.length >= 3 && qn.includes(k)) best = Math.max(best, 50); // 「UNIQLO優衣庫」找到「UNIQLO」
  }
  if (best) return best;
  const name = e.keys.join(' ');
  const all = name + ' ' + (e.extra ?? '');
  if (toks.length > 1 && toks.every((t) => name.includes(t))) return 45;
  if (toks.length > 1 && toks.every((t) => all.includes(t)) && toks.some((t) => name.includes(t))) return 40;
  const ps = toks.flatMap(pairs);
  if (ps.length > toks.length && ps.every((t) => name.includes(t))) return 30;
  // 只配到縣市、行政區、集團（例如「台中」列出台中的商場），排在名稱符合的後面
  if (e.extra && toks.every((t) => all.includes(t))) return 20;
  return 0;
}

// 找不到時的「相近名稱」：去掉商場通用字再比兩字組重疊（「新生廣場」不會因為「廣場」配到別的商場）
const GENERIC = /購物中心|購物廣場|百貨公司|百貨|廣場|商場|商城|outlet|mall|plaza|park|店|館/g;
const grams = (s: string) => {
  const x = s.replace(GENERIC, '');
  const out = new Set<string>();
  for (let i = 0; i < x.length - 1; i++) out.add(x.slice(i, i + 2));
  return out;
};
/** 相近程度 0～1（Dice 係數），用在找不到結果時的建議 */
export function similar(e: Entry, q: string) {
  const a = grams(norm(q));
  if (a.size === 0) return 0;
  let best = 0;
  for (const k of e.keys) {
    const b = grams(k);
    if (!b.size) continue;
    let n = 0;
    for (const g of a) if (b.has(g)) n++;
    best = Math.max(best, (2 * n) / (a.size + b.size));
  }
  return best;
}
