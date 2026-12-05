// 新品牌和既有品牌的「相近」比對：擷取到沒見過的名稱時，先看是不是既有品牌的另一種寫法。
// 兩層：
// - coreKey：去掉店型字尾、括號註記、臺北車站櫃名後綴的經營公司（「品牌-公司」）、韓文「의」後的比對鍵。
//   相同就直接當成同一品牌（高把握，自動歸到既有品牌並加別名）。
// - similar：中文名稱互相包含（以對方開頭，或至少 3 字且占一半以上），或英文部分相同／一方以另一方開頭（至少 4 個字母）。只當「可能是別名」提示，不自動合併
//   （例如「金安德森皮件」包含「金安德森」，但兩者是不同產品線）。
import { brandKey } from './store.ts';

// 店型字尾：去掉後仍是同一品牌
const STORE_SUFFIX = /(期間限定店|期間限定|快閃店|專賣店|旗艦店|概念店|門市|專櫃|\s(FACTORY\s)?OUTLETS?|\s(FLAGSHIP\s)?STORE|\sSHOP)$/iu;

/** 比對前先整理：韓文「의」換「的」、去括號註記、去店型字尾、「品牌-公司」只留品牌 */
export function coreName(name: string) {
  let n = name.normalize('NFKC').replace(/의/g, '的').replace(/[（(][^)）]*[)）]/g, ' ').trim();
  // 臺北車站等櫃名「品牌-經營公司」：兩邊都是中文時只留前半（例如「聖瑪莉-歐立」「祿大-祿大」）
  const m = n.match(/^([\p{Script=Han}A-Za-z0-9 ]{2,})-(\p{Script=Han}{2,})$/u);
  if (m) n = m[1];
  for (let i = 0; i < 2; i++) n = n.replace(/\s+/g, ' ').trim().replace(STORE_SUFFIX, '').trim();
  return n;
}

export const coreKey = (name: string) => brandKey(coreName(name));

// 常見的中文業種詞：只有這些字相同時不算相近（「1010湘食堂」和「御盤de食堂」不是同一家）
const GENERIC_HAN = new Set('食堂 牛排 生活 百貨 咖啡 餐廳 廚房 珠寶 飾品 服飾 精品 茶飲 甜點 烘焙 麵包 火鍋 燒肉 拉麵 小館 家居 寢具 美學 選物 文創 玩具 眼鏡 鞋業 皮件 國際 台灣 日本 韓國 義式 法式 美式 港式 泰式 鐵板 鐵板燒 女鞋 男鞋 童鞋 女包 女裝 男裝 童裝 休閒服 休閒館 西服 襯衫 內衣 泳裝 按摩椅 冰淇淋 漢堡 可麗餅 咖啡館 洋菓子 健康 生活館 家具 寢飾 茶館 料理 食品 藥妝 美妝'.split(' '));
const hanRuns = (s: string) => (coreName(s).match(/\p{Script=Han}{2,}/gu) ?? []).map((x) => x.replace(/的/g, '')).filter((x) => x.length >= 2);
/** 英文部分拆成單字（去重音、大寫）：「ABC-MART GRAND STAGE」→ ABC、MART、GRAND、STAGE */
const latinWords = (s: string) =>
  coreName(s).normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase().replace(/['’]/g, '').match(/[A-Z0-9]+/g) ?? [];

// 太普通、不能單獨當英文比對依據的字
const GENERIC_LATIN_KEY = new Set('CAFE COFFEE SHOP STORE HOME KIDS BABY STUDIO LIFE STYLE OUTLET HOUSE THE NEW GOLF SPORT BEAUTY DESIGN TAIWAN TOKYO PARIS SELECT PLUS SIGNATURE MARKET KITCHEN APPLE STAR LOVE BLUE PINK BLACK WHITE GOLD MOON CITY'.split(' '));

export type Named = { id: string; names: string[] };

/** 建立「相近」查詢索引；回傳一個函式，輸入新名稱，回傳可能相同的既有品牌 id（最多 3 個） */
export function similarIndex(brands: Named[]) {
  const han: { id: string; run: string }[] = [];
  const latin: { id: string; words: string[] }[] = [];
  for (const b of brands)
    for (const n of b.names) {
      for (const r of hanRuns(n)) han.push({ id: b.id, run: r });
      const w = latinWords(n);
      if (w.join('').replace(/[0-9]/g, '').length >= 4) latin.push({ id: b.id, words: w });
    }
  return (name: string, self?: string) => {
    const hit = new Map<string, number>();
    // 英文部分：以整個單字比，一方的單字是另一方的開頭（「ABC MART」→「ABC-MART GRAND STAGE」）；
    // 較短的一方至少 4 個字母，且不能只是普通字
    const lw = latinWords(name);
    if (lw.length)
      for (const x of latin) {
        const [s2, l2] = lw.length <= x.words.length ? [lw, x.words] : [x.words, lw];
        const letters = s2.join('').replace(/[0-9]/g, '');
        if (letters.length < 4 || (s2.length === 1 && GENERIC_LATIN_KEY.has(s2[0]))) continue;
        if (s2.every((w, i) => w === l2[i])) hit.set(x.id, (hit.get(x.id) ?? 0) + letters.length);
      }
    for (const r of hanRuns(name))
      for (const h of han) {
        // 互相包含：較長的一方以較短的開頭（「撈八生」→「撈八生海南雞飯」），
        // 或較短的一方占一半以上（避免「新光」這種短詞亂配）；較短的一方至少 2 個字
        const [s, l] = r.length <= h.run.length ? [r, h.run] : [h.run, r];
        if (GENERIC_HAN.has(s)) continue;
        if ((s.length >= 2 && l.startsWith(s)) || (s.length >= 3 && l.includes(s) && s.length * 2 >= l.length))
          hit.set(h.id, (hit.get(h.id) ?? 0) + s.length * 2);
      }
    if (self) hit.delete(self);
    return [...hit].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id);
  };
}

/** 兩個名稱是否相近（同一樓層改名判斷用）：coreKey 相同，或符合 similarIndex 的規則 */
export function similarNames(a: string, b: string) {
  if (coreKey(a) === coreKey(b)) return true;
  return similarIndex([{ id: 'x', names: [a] }])(b).length > 0;
}
