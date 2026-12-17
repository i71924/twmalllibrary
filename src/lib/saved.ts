// 收藏與自訂清單（P1-11）：免登入，存在這台裝置的瀏覽器（localStorage），不會傳到伺服器。
// 之後若加登入同步：只要換掉 store 的 load／save（例如改成呼叫 API），其他程式不用改。
export type Item = { t: 'm' | 'b'; id: string; name: string };
export type List = { id: string; name: string; items: Item[]; created: string };
type State = { v: 1; lists: List[] };

const KEY = 'twml:saved:v1';
export const DEFAULT_ID = 'fav';

const store = {
  load(): State | null {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch {
      return null;
    }
  },
  save(s: State) {
    localStorage.setItem(KEY, JSON.stringify(s));
    window.dispatchEvent(new CustomEvent('saved-change'));
  },
};

const today = () => new Date().toISOString().slice(0, 10);
export function state(): State {
  const s = store.load();
  if (s?.v === 1 && Array.isArray(s.lists) && s.lists.some((l) => l.id === DEFAULT_ID)) return s;
  return { v: 1, lists: [{ id: DEFAULT_ID, name: '我的收藏', items: [], created: today() }, ...(s?.lists ?? []).filter((l) => l.id !== DEFAULT_ID)] };
}
const write = (fn: (s: State) => void) => {
  const s = state();
  fn(s);
  store.save(s);
};
export const lists = () => state().lists;
export const has = (listId: string, t: Item['t'], id: string) => !!lists().find((l) => l.id === listId)?.items.some((i) => i.t === t && i.id === id);
export const inAny = (t: Item['t'], id: string) => lists().some((l) => l.items.some((i) => i.t === t && i.id === id));

export function toggle(listId: string, item: Item) {
  write((s) => {
    const l = s.lists.find((x) => x.id === listId);
    if (!l) return;
    const k = l.items.findIndex((i) => i.t === item.t && i.id === item.id);
    if (k >= 0) l.items.splice(k, 1);
    else l.items.unshift(item);
  });
}
export function createList(name: string, items: Item[] = []) {
  const id = 'l' + Date.now().toString(36);
  write((s) => s.lists.push({ id, name: name.trim() || '未命名清單', items, created: today() }));
  return id;
}
export const renameList = (id: string, name: string) => write((s) => s.lists.forEach((l) => l.id === id && (l.name = name.trim() || l.name)));
export const deleteList = (id: string) => write((s) => (s.lists = s.lists.filter((l) => l.id !== id || l.id === DEFAULT_ID)));
export const removeItem = (listId: string, t: Item['t'], id: string) =>
  write((s) => s.lists.forEach((l) => l.id === listId && (l.items = l.items.filter((i) => !(i.t === t && i.id === id)))));

/** 分享連結：清單名稱＋商場 id＋品牌 id（不含其他資料） */
export function shareUrl(l: List) {
  const p = new URLSearchParams({ name: l.name });
  const m = l.items.filter((i) => i.t === 'm').map((i) => i.id);
  const b = l.items.filter((i) => i.t === 'b').map((i) => i.id);
  if (m.length) p.set('m', m.join(','));
  if (b.length) p.set('b', b.join(','));
  return `${location.origin}/saved/?${p}`;
}
