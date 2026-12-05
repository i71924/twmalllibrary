// ai-verify 的判定規則（純函式，scripts/test/verify-rules.test.ts 有測試）。
// 2026-12-05 PR #316／#317 查核後補強：
//   - 引文要講的是這個品牌（不能是同頁其他品牌、母公司團隊、促銷文案）
//   - 通過的證據之間不能在關鍵事實上互相矛盾（目標客群性別、寢具還是穿戴）
//   - 疑似重複的品牌先合併，不要各寫各的分類
import { brandKey, latinKey } from '../../scrapers/lib/store.ts';
import { similarIndex, type Named } from '../../scrapers/lib/match.ts';
import { norm } from './evidence.ts';

// ---------- 名稱是否出現在文字裡 ----------

/** 名稱切成可比對的片段：英數段（≥2 字）與中日韓文段（≥2 字），全部出現在文字裡才算提到這個名稱 */
export const nameTokens = (n: string) =>
  (n.replace(/臺/g, '台').normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [])
    .flatMap((w) => w.match(/[A-Za-z0-9]+|[^A-Za-z0-9]+/g) ?? [])
    .map(norm)
    // 樓層字（2F、B1）是擷取時帶進來的，官網上不會有
    .filter((t) => t.length >= 2 && !/^(b?\d+f|b\d+)$/.test(t));

/** 文字（已正規化）是否提到這個名稱：全部片段都出現，或任一片段是夠長的專有名詞（英文 ≥4 字母、中文 ≥3 字） */
export function mentions(textNorm: string, name: string, loose = false) {
  const t = nameTokens(name);
  if (!t.length) return false;
  if (t.every((x) => textNorm.includes(x))) return true;
  return loose && t.some((x) => (/^[a-z0-9]+$/.test(x) ? x.replace(/\d/g, '').length >= 4 : x.length >= 3) && textNorm.includes(x));
}

// ---------- 引文是否在講這個品牌 ----------

/** 促銷、兌換文案：說不出業種，不能當分類證據 */
const PROMO = /兌換|房卡|折價|優惠|滿額|贈送|即贈|好禮|集點|抽獎|折扣|限時/;
/** 只講經營團隊、不講這家店 */
const TEAM = /團隊/;
/** 引文前後看多少字（正規化後）來找品牌名稱：商場頁、API 的同一筆資料裡，品牌名稱通常在介紹前方（有時在後方的網址欄） */
const WINDOW_BEFORE = 400;
const WINDOW_AFTER = 200;

export type Relevance = { ok: true } | { ok: false; reason: string };

/**
 * 引文是否支持「這個品牌」的分類。
 * @param pageNorm 網頁文字（已正規化，可見文字或原始碼，看原文在哪裡找到）
 * @param quote AI 的引文（原樣）
 * @param names 目標品牌的名稱與別名
 * @param others 其他品牌的名稱（用來抓「引文在講同頁別的品牌」）
 * @param brandSite 證據是品牌自己的網站（整頁都在講這個品牌）
 */
export function quoteRelevance(pageNorm: string, quote: string, names: string[], others: (q: string) => string | null, brandSite: boolean): Relevance {
  const q = norm(quote);
  const inQuote = names.some((n) => mentions(q, n, true));
  if (PROMO.test(quote) && !inQuote) return { ok: false, reason: '引文是促銷／兌換文案，看不出業種' };
  if (PROMO.test(quote) && q.length < 40) return { ok: false, reason: '引文是促銷／兌換文案，看不出業種' };
  if (inQuote || brandSite) return { ok: true };
  const other = others(quote);
  if (other) return { ok: false, reason: `引文在講別的品牌（${other}），沒有提到這個品牌` };
  if (TEAM.test(quote)) return { ok: false, reason: '引文在講經營團隊，不是這家店的業種' };
  const first = norm(quote.split(/…+|\.{3,}|⋯+/)[0]);
  const at = first ? pageNorm.indexOf(first) : -1;
  if (at < 0) return { ok: true }; // 找不到位置（例如分段引文）時不額外判斷
  const around = pageNorm.slice(Math.max(0, at - WINDOW_BEFORE), at + first.length + WINDOW_AFTER);
  if (names.some((n) => mentions(around, n, true))) return { ok: true };
  return { ok: false, reason: '引文前後都沒有提到這個品牌（可能在講同頁其他品牌）' };
}

/** 建立「引文提到哪個別的品牌」查詢：只看夠長、不普通的英文名稱，避免誤判 */
export function otherBrandFinder(all: Named[], selfIds: string[]) {
  const keys: { key: string; name: string }[] = [];
  const self = new Set(selfIds);
  const selfKeys = new Set(all.filter((b) => self.has(b.id)).flatMap((b) => b.names.map((n) => latinOnly(n))));
  for (const b of all) {
    if (self.has(b.id)) continue;
    for (const n of b.names) {
      const k = latinOnly(n);
      // 太短或普通的字（COFFEE、STORE）不算；目標品牌名稱包含它（JUN ⊂ JUN MEN）也不算
      if (k.length >= 5 && /^[A-Z0-9]+$/.test(k) && ![...selfKeys].some((s) => s.includes(k))) keys.push({ key: k, name: n });
    }
  }
  return (quote: string) => {
    const words = quote.normalize('NFKC').toUpperCase().match(/[A-Z0-9]+(?:[ &.'-]+[A-Z0-9]+)*/g) ?? [];
    for (const w of words) {
      const wk = w.replace(/[^A-Z0-9]/g, '');
      const hit = keys.find((x) => x.key === wk);
      if (hit) return hit.name;
    }
    return null;
  };
}
const latinOnly = (n: string) => n.normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// ---------- 證據互相矛盾 ----------

const FEMALE = /女性|女裝|女士|女鞋|女包|粉領|淑女|女孩/;
const MALE = /男性|男裝|男士|男鞋|男包|紳士/;
const BEDDING = /寢具|寢飾|床組|床墊|被套|枕頭/;
const WEAR = /服飾|服裝|女裝|男裝|洋裝|上衣|鞋款|女鞋|男鞋/;

/**
 * 同一筆決策的證據在關鍵事實上是否互相矛盾。回傳矛盾說明（含各引文），沒有則回傳 null。
 * 只看「只講一邊」的引文：同一句同時寫男女（「男女鞋款」）不算訊號。
 */
export function contradiction(quotes: { url: string; quote: string }[]): string | null {
  const side = (q: string, a: RegExp, b: RegExp) => (a.test(q) && !b.test(q) ? 'a' : b.test(q) && !a.test(q) ? 'b' : null);
  const check = (a: RegExp, b: RegExp, la: string, lb: string) => {
    const qa = quotes.filter((x) => side(x.quote, a, b) === 'a');
    const qb = quotes.filter((x) => side(x.quote, a, b) === 'b');
    if (!qa.length || !qb.length) return null;
    return `證據互相矛盾（${la} vs ${lb}）：「${qa[0].quote}」（${qa[0].url}）／「${qb[0].quote}」（${qb[0].url}）`;
  };
  return check(FEMALE, MALE, '女性', '男性') ?? check(BEDDING, WEAR, '寢具', '服飾鞋款');
}

// ---------- 疑似重複品牌 ----------

/** 去掉不影響品牌身分的字：Hot Pot、Official shop、GROUP、便利商店／超商、min／mini、分店名，並統一常見寫法 */
export function dupKey(name: string) {
  let n = name.normalize('NFKC').toUpperCase();
  n = n.replace(/7-?11|7-?ELEVEN/g, '7ELEVEN');
  n = n.replace(/\b(HOT ?POT|OFFICIAL ?SHOP|OFFICIAL|GROUP|MINI|MIN|SHOP|STORE)\b/g, ' ');
  n = n.replace(/便利商店|便利超商|超商/g, ' ').replace(/[\p{Script=Han}A-Z\d]{2,6}店$/u, ' '); // 「台北101店」等分店名
  n = n.replace(/\bMAN\b/g, 'MEN');
  const k = brandKey(n);
  return k.length >= 2 ? k : brandKey(name); // 整個名稱都被去掉時（「誠品書店」）用原名
}

/** 兩個字串的 Damerau-Levenshtein 距離是否 ≤1（GIORGID/GIORGIO、KHUN/KUHN） */
export function oneEditApart(a: string, b: string) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true; // 換一個字
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); // 相鄰對調
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  return s.slice(i) === l.slice(i + 1); // 多一個字
}

export type DupHit = { id: string; name: string; why: string };

/**
 * 建立疑似重複查詢。命中規則（任一）：
 *   - dupKey 相同
 *   - 英文部分 ≥8 字母且只差一個字（拼錯）
 *   - 相近名稱（similarIndex）且對方已經是同一個分類（同一品牌的不同寫法，應該合併而不是各寫各的）
 */
export function dupFinder(all: (Named & { category: string | null })[]) {
  const byKey = new Map<string, Named[]>();
  for (const b of all) for (const n of b.names) byKey.set(dupKey(n), [...(byKey.get(dupKey(n)) ?? []), b]);
  const latin = all.flatMap((b) => b.names.map((n) => ({ b, k: latinKey(n) || (/[\p{Script=Han}]/u.test(n) ? '' : brandKey(n)) }))).filter((x) => x.k.replace(/\d/g, '').length >= 8);
  const sim = similarIndex(all);
  const cat = new Map(all.map((b) => [b.id, b.category]));
  return (id: string, names: string[], category: string | null): DupHit[] => {
    const out = new Map<string, DupHit>();
    const add = (b: Named, why: string) => b.id !== id && !out.has(b.id) && out.set(b.id, { id: b.id, name: b.names[0], why });
    for (const n of names) for (const b of byKey.get(dupKey(n)) ?? []) add(b, '名稱只差店型字尾或寫法');
    for (const n of names) {
      const k = latinKey(n) || (/[\p{Script=Han}]/u.test(n) ? '' : brandKey(n));
      if (k.replace(/\d/g, '').length < 8) continue; // 太短的字只差一個字多半是不同品牌（SNATCH／SWATCH）
      for (const x of latin) if (x.k !== k && oneEditApart(x.k, k)) add(x.b, `英文只差一個字（${k}／${x.k}）`);
    }
    if (category)
      for (const n of names)
        for (const other of sim(n, id)) {
          const b = all.find((x) => x.id === other);
          if (b && cat.get(other) === category) add(b, '名稱相近且已是同一分類');
        }
    return [...out.values()];
  };
}
