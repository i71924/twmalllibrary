// 品牌名稱的「有辨識力的字」：判斷兩個名稱是否可能是同一品牌（ai-merge-batch、brand-master-batch 共用）。
// 太常見、沒有辨識力的字：只共用這些不算候選
const STOP_LATIN = new Set(
  'THE AND FOR CLUB HOME STORE SHOP COFFEE CAFE TEA BAR BEAUTY BEAUTE PARIS LONDON TOKYO TAIWAN NEW STYLE DESIGN COLLECTION LIFE KIDS KID WOMEN WOMAN MEN MAN BABY LADIES LADY OUTLET KITCHEN FACTORY SELECT GOLF SPORT SPORTS INTERNATIONAL GROUP FASHION JEANS DENIM SHOES BAGS WATCH CONCEPT LAB HOUSE WORLD PLUS MINI'.split(
    ' ',
  ),
);
const STOP_CJK = new Set(
  '女裝 男裝 服飾 童裝 女鞋 男鞋 鞋 包 女包 專櫃 國際櫃 旗艦店 生活館 精品 名品 美食 餐廳 咖啡 台灣 國際 食堂 專賣店 系列 休閒服 西服 皮件 寢具 家居 生活 世界 料理 館 店 屋 坊 堂 鋪 本舖 概念店 快閃店 期間限定 美妝 保養 彩妝 內衣 眼鏡 珠寶 金飾 家電 玩具 婦嬰 日本 韓國 法國 義大利'.split(
    ' ',
  ),
);

export type Tokens = { latin: Set<string>; first: string | null; cjk: string[]; key: string };
export function tokens(name: string): Tokens {
  const n = name.normalize('NFKD').replace(/\p{M}+/gu, '').normalize('NFKC').toUpperCase();
  const words = (n.match(/[A-Z0-9]+(?:['’.&][A-Z0-9]+)*/g) ?? []).map((w) => w.replace(/['’.&]/g, ''));
  const latin = new Set(words.filter((w) => w.length >= 3 && !STOP_LATIN.has(w) && !/^\d+$/.test(w)));
  const cjk = (n.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+/gu) ?? []).filter((w) => w.length >= 2);
  // 英數全部接起來（「SK-II」→「SKII」），短品牌名（MAC、GU）靠這個比對
  const key = (n.match(/[A-Z0-9]/g) ?? []).join('');
  return { latin, first: words[0] ?? null, cjk, key };
}

/** 兩個名稱共用的有辨識力的字；沒有就回傳空陣列 */
export function shared(a: Tokens, b: Tokens): string[] {
  const out = new Set<string>();
  // 共用的英文字要是其中一方的第一個字（「BOBBI BROWN」與「Molton Brown」只是剛好都有 BROWN）
  for (const w of a.latin) if (b.latin.has(w) && (a.first === w || b.first === w)) out.add(w);
  if (a.key.length >= 2 && a.key === b.key) out.add(a.key);
  for (const x of a.cjk)
    for (const y of b.cjk) {
      // 中文名稱常是「資生堂東京櫃」這種一整串，所以用包含關係比對
      const [s, l] = x.length <= y.length ? [x, y] : [y, x];
      if (l.includes(s) && !STOP_CJK.has(s)) out.add(s);
    }
  return [...out];
}

