// 全站共用的數字格式（伺服器端與瀏覽器端都能用，不能 import node 模組）。

/** 百分比數值，四捨五入到一位小數。分母為 0 時回 0。 */
export const pct1 = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);

/**
 * 百分比文字（不含 %）：全站一律一位小數，例如 97.6、83.0。
 * 大於 0 但四捨五入後是 0.0 的寫「<0.1」，避免把有的東西寫成 0。
 */
export const fmtPct = (p: number) => (p > 0 && p < 0.05 ? '<0.1' : (Math.round(p * 10) / 10).toFixed(1));

/** 由分子分母直接得到百分比文字。 */
export const pctText = (n: number, d: number) => fmtPct(d ? (n / d) * 100 : 0);
