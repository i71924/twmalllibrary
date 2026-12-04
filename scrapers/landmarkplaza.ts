// 國泰置地廣場（桃園 3 店）：三店是同一套網站，樓層導覽 /floor/category/<id>，每頁 4 筆、用 ?page= 翻頁。
// - 小檜溪：分類就是樓層（1F 蒔遇好日…），品牌卡有 <span class="num">樓層</span>；
//   品牌業種要另外用「品牌類別」篩選（?index_tag_id=）查一次才知道。
// - 八德：分類是主題（風格穿搭、饗宴食光、萬家福B2商店街…），樓層寫在品牌名稱前面「1F / KANGOL」。
// - 桃園（青埔）：分類是主力店（青淘市集、Xpark、和逸飯店、新光影城…），品牌卡有樓層（影城是「1-5F」）。
// /restaurant（訂位頁）的餐廳都已在樓層導覽裡，只拿它的分類（主題餐廳）補小檜溪沒標品牌類別的餐廳。營業時間、地址、電話在頁尾 <address class="contactInfo">。
import { getText, run, text } from './lib/http.ts';
import { loadBrandIndex, mergeMall, parseAddress, saveRaw, type ScrapedMall } from './lib/store.ts';

const STORES = [
  { id: 'landmark-xiaokuaixi', name: '置地生活廣場 小檜溪店', host: 'xiaokuaixi', categoryIsFloor: true },
  { id: 'landmark-bade', name: '置地生活廣場 八德店', host: 'bade', categoryIsFloor: false },
  { id: 'landmark-taoyuan', name: '置地廣場 桃園店', host: 'taoyuan', categoryIsFloor: false },
];

// 青淘市集裡的販賣機、拍貼機、投幣按摩椅，以及飯店住宿方案，不是櫃位
const NOT_SHOP = /(智能販賣機|拍貼機|投幣式按摩椅)$|^Blu Night/;

const ORDER = (f: string) => (/^B(\d+)/.test(f) ? -parseInt(f.slice(1)) : parseInt(f));

/** 「1F」「B2」「B1F」「1-5F」→ 樓層 id（跨樓層的取最低樓） */
function floorId(raw: string) {
  const s = raw.trim().toUpperCase().replace(/\s+/g, '');
  const b = s.match(/^B(\d+)F?/);
  if (b) return `B${b[1]}`;
  const f = s.match(/^(\d+)(?:-\d+)?F/);
  return f ? `${f[1]}F` : null;
}

type Card = { floor: string | null; name: string; href: string };

/** 解析一頁的品牌卡 */
function parseCards(html: string): Card[] {
  return [...html.matchAll(/class="dataItem">([\s\S]*?)<!-- item end -->/g)].map((m) => {
    const x = m[1];
    const num = x.match(/class="num">\s*([^<]*?)\s*</)?.[1] ?? null;
    const a = x.match(/<h3 class="title">\s*<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/);
    let name = text(a?.[2] ?? '');
    let floor = num ? floorId(num) : null;
    // 八德：「1F / KANGOL」
    const pre = name.match(/^((?:B?\d+(?:-\d+)?F?)(?:[、,]\s*B?\d+F?)*)\s*[\/／]\s*(.+)$/i);
    if (pre) {
      floor ??= floorId(pre[1]);
      name = pre[2].trim();
    }
    return { floor, name, href: a?.[1] ?? '' };
  });
}

/** 讀一個分類（可加篩選參數）的所有頁 */
async function readAll(url: string): Promise<Card[]> {
  const out: Card[] = [];
  const first = await getText(url);
  out.push(...parseCards(first));
  const pages = Math.max(1, ...[...first.matchAll(/data-page="(\d+)"/g)].map((m) => +m[1]));
  const sep = url.includes('?') ? '&' : '?';
  for (let p = 2; p <= pages; p++) out.push(...parseCards(await getText(`${url}${sep}page=${p}`)));
  return out;
}

/** 頁尾聯絡資訊 */
function contact(html: string) {
  const box = html.match(/<address class="contactInfo">([\s\S]*?)<\/address>/)?.[1] ?? '';
  const item = (cls: string) => {
    const li = box.match(new RegExp(`<li class="${cls} infoItem">([\\s\\S]*?)</li>`))?.[1];
    return li ? text(li.replace(/<span class="label">[\s\S]*?<\/span>/, '')) : null;
  };
  const hours =
    item('time')
      ?.split(/[｜|]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join('\n') || null;
  return { address: item('address') ?? '', phone: item('tel'), hours };
}

run(async () => {
  const idx = loadBrandIndex();
  for (const s of STORES) {
    const BASE = `https://${s.host}.landmarkplaza.com.tw`;
    const home = await getText(`${BASE}/`);
    const firstFloor = await getText(`${BASE}/floor`); // 會轉址到第一個分類
    // 左側分類清單：<a href=".../floor/category/<id>" id="class_current_<id>"> <span class="num">1F</span> <span class="text">名稱</span>
    const cats = [...firstFloor.matchAll(/class="classItem floor">([\s\S]*?)<\/li>/g)].map((m) => ({
      id: m[1].match(/floor\/category\/(\d+)/)?.[1] ?? '',
      num: text(m[1].match(/class="num">([\s\S]*?)<\/span>/)?.[1] ?? ''),
      name: text(m[1].match(/class="text">([\s\S]*?)<\/span>/)?.[1] ?? ''),
    }));
    if (!cats.length) throw new Error(`${s.name}：找不到樓層導覽分類`);

    // 訂位頁的餐廳分類：<div class="classTitle">主題餐廳</div> … <h3 class="title">卡啡那</h3>
    const restHtml = await getText(`${BASE}/restaurant`);
    const restCat = new Map(
      [...restHtml.matchAll(/class="classTitle">([\s\S]*?)<\/div>[\s\S]*?<h3 class="title">([\s\S]*?)<\/h3>/g)].map((m) => [text(m[2]), text(m[1])]),
    );

    // 依樓層 id 收集；同一櫃位可能出現在多個分類，以第一次出現為準（用品牌頁網址去重）
    const floors = new Map<string, { theme: string | null; shops: Map<string, { name: string; source_category: string | null }> }>();
    const seen = new Set<string>();
    const noFloor: string[] = [];
    for (const c of cats) {
      const url = `${BASE}/floor/category/${c.id}`;
      const cards = await readAll(url);
      // 小檜溪：分類是樓層，業種用「品牌類別」篩選取得（官網很多品牌沒標類別，會是 null）
      const tagOf = new Map<string, string>();
      if (s.categoryIsFloor) {
        const html = await getText(url);
        const tags = new Map([...html.matchAll(/<a data-id="(\d+)" class="[^"]*">([^<]*)<\/a>/g)].map((m) => [m[1], text(m[2])]));
        for (const [tid, tname] of tags)
          for (const k of await readAll(`${url}?index_tag_id=${tid}`)) if (!tagOf.has(k.href)) tagOf.set(k.href, tname);
      }
      for (const k of cards) {
        const fid = k.floor ?? (s.categoryIsFloor ? floorId(c.num) : null);
        if (!fid || !k.name) {
          noFloor.push(k.name);
          continue;
        }
        if (NOT_SHOP.test(k.name)) continue;
        const key = k.href || `${fid}|${k.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!floors.has(fid)) floors.set(fid, { theme: s.categoryIsFloor && floorId(c.num) === fid ? c.name || null : null, shops: new Map() });
        const shops = floors.get(fid)!.shops;
        if (!shops.has(k.name)) shops.set(k.name, { name: k.name, source_category: s.categoryIsFloor ? (tagOf.get(k.href) ?? restCat.get(k.name) ?? null) : c.name });
      }
    }
    if (noFloor.length) console.warn(`${s.name}：${noFloor.length} 個品牌沒有樓層，略過：${noFloor.join('、')}`);

    const floorList: ScrapedMall['buildings'][number]['floors'] = [...floors.entries()]
      .sort((a, b) => ORDER(a[0]) - ORDER(b[0]))
      .map(([id, f]) => ({ id, label: id, theme: f.theme, shops: [...f.shops.values()] }));

    const { address, phone, hours } = contact(home);
    saveRaw('landmarkplaza', s.id, { address, phone, hours, cats, floors: floorList.map((f) => [f.id, f.shops.length]) });

    const { city, district } = parseAddress(address);
    const n = floorList.reduce((k, f) => k + f.shops.length, 0);
    const added = mergeMall(
      {
        base: {
          id: s.id,
          name: s.name,
          group: 'landmarkplaza',
          type: 'shopping_mall',
          status: 'open',
          city,
          district,
          address,
          geo: null,
          phone,
          website: `${BASE}/`,
          opened: null,
          floor_area_ping: null,
          parking: { car: null, motorcycle: null, fee_note: null },
          hours,
          transit: null,
          operator: null,
        },
        sourceUrl: `${BASE}/floor`,
        buildings: [{ id: 'main', name: s.name, floors: floorList }],
      },
      idx,
    );
    console.log(`${s.name}: ${n} 個櫃位，新增 ${added}`);
  }
});
