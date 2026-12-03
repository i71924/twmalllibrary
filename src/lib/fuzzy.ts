// 商場列表的模糊搜尋（瀏覽器端，也可在建置時用）。
// 支援：
// - 全形半形、大小寫、臺／台、空白與標點都不影響
// - 簡稱：查詢字依序出現在名稱裡就算（「遠百」→「遠東百貨」、「新光三越信義」→「新光三越 台北信義新天地」）
// - 錯一個字：查詢 4 個字以上時，容許一個字打錯（「新光三悅」→「新光三越」）
// - 多個關鍵字用空白分開，每個都要對到（「遠東 高雄」）

export const norm = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/臺/g, '台')
    .replace(/[\s\-_.,·・&+!！()（）【】\[\]|/\\'’"]/g, '');

/** 查詢字依序出現在文字裡（中間可以跳字），而且跨度不能太長（避免長字串裡零散對到）；從每個起點各試一次 */
function subsequence(q: string, t: string) {
  const chars = [...t];
  for (let start = 0; start < chars.length; start++) {
    if (chars[start] !== q[0]) continue;
    let i = 1;
    for (let k = start + 1; k < chars.length && i < q.length; k++) {
      if (k - start >= q.length * 3) break;
      if (chars[k] === q[i]) i++;
    }
    if (i === q.length) return true;
  }
  return false;
}

/** 文字裡有沒有一段和查詢字只差一個字（替換一個字） */
function oneTypo(q: string, t: string) {
  if (q.length < 4) return false;
  for (let i = 0; i + q.length <= t.length; i++) {
    let diff = 0;
    for (let j = 0; j < q.length && diff <= 1; j++) if (t[i + j] !== q[j]) diff++;
    if (diff <= 1) return true;
  }
  return false;
}

/** 分數：0 表示不符；越大越相關（完全包含 > 依序出現 > 錯一字） */
export function score(query: string, haystack: string[]) {
  const words = query.split(/\s+/).map(norm).filter(Boolean);
  if (!words.length) return 1;
  const fields = haystack.map(norm).filter(Boolean);
  let total = 0;
  for (const w of words) {
    let best = 0;
    for (const f of fields) {
      if (f.includes(w)) best = Math.max(best, f.startsWith(w) ? 4 : 3);
      else if (w.length >= 2 && subsequence(w, f)) best = Math.max(best, 2);
      else if (oneTypo(w, f)) best = Math.max(best, 1);
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}
