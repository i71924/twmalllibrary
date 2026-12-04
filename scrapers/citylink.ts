// 潤泰 CITYLINK（南港、松山壹號、松山貳號、內湖、三重）：官網是 WordPress，各店在自己的子路徑。
// 選單（#primary-menu）列出分類 ?cat=N，分類頁每頁 10 筆、以 ?paged=N 翻頁，
// 品牌卡標題是「品牌名｜樓層」（南港店是「品牌名｜C棟7F」，分隔符號有 | ｜ │ 三種，也有沒分隔只空白的）。
// 沒有一頁就有全部品牌，要把所有分類頁合起來去重；大類頁（食尚大道、服飾配件…）不一定包含子類的品牌，所以大類、子類都要抓。
// 「路易莎咖啡｜B棟1F&A棟2F」是兩個櫃位；「SELF ROOM｜1-2F」跨樓層只放在最低樓層。
// 標題沒有樓層的（例如松山店蔦屋書店裡的店中店、活動文章）略過。地址、電話、營業時間在頁尾。
import { getText, run, text } from './lib/http.ts';
import { loadBrandIndex, mergeMall, parseAddress, saveRaw, type ScrapedMall } from './lib/store.ts';

const SITE = 'https://www.citylink.tw';

const STORES = [
  { id: 'citylink-nangang', name: 'CITYLINK 南港店', path: '/' },
  { id: 'citylink-songshan', name: 'CITYLINK 松山壹號店', path: '/songshan/' },
  { id: 'citylink-songshan2', name: 'CITYLINK 松山貳號店', path: '/songshan2/' },
  { id: 'citylink-neihu', name: 'CITYLINK 內湖店', path: '/neihu/' },
  { id: 'citylink-sanchong', name: 'CITYLINK 三重店', path: '/sanchong/' },
];

// 不是品牌的分類
const SKIP_CATS = new Set(['最新消息']);

const FLOOR = String.raw`(?:[A-Z]棟)?B?\d+(?:-\d+)?F`;
const TITLE_RE = new RegExp(String.raw`^(.*?)[\s|｜│]+(${FLOOR}(?:\s*[&＆、]\s*${FLOOR})*)$`, 'i');

const floorOrder = (f: string) => (/^B(\d+)$/.test(f) ? -parseInt(f.slice(1)) : parseInt(f));

/** 「金春喜韓廚 | C棟7F」→ { name, spots: [{ building: 'c', floor: '7F' }] }；沒有樓層回傳 null */
function parseTitle(raw: string) {
  const t = text(raw).replace(/Ｆ/g, 'F').replace(/\s+/g, ' ').trim();
  const m = t.match(TITLE_RE);
  if (!m) return null;
  const name = m[1].replace(/\s*[|｜│]\s*/g, ' ').trim();
  if (!name) return null;
  const spots = m[2].split(/\s*[&＆、]\s*/).map((s) => {
    const [, b, lv] = s.toUpperCase().match(/^(?:([A-Z])棟)?(B?\d+)/)!;
    // 地下樓層 B1、B2；地上 1F、2F；跨樓層（1-2F）取最低樓層
    return { building: b ? b.toLowerCase() : 'main', floor: lv.startsWith('B') ? lv : `${lv}F` };
  });
  return { name, spots };
}

async function scrapeStore(s: (typeof STORES)[number], idx: ReturnType<typeof loadBrandIndex>) {
  const base = `${SITE}${s.path}`;
  const home = await getText(base);

  // 選單分類：有子選單的是大類；source_category 優先用子類名稱
  const menu = home.match(/id="primary-menu"[\s\S]*?<\/ul><\/div>/)?.[0] ?? '';
  const cats = [...menu.matchAll(/<li[^>]*class="([^"]*)"[^>]*><a href="[^"]*\?cat=(\d+)">([^<]+)<\/a>/g)]
    .map((m) => ({ id: m[2], name: text(m[3]), parent: m[1].includes('menu-item-has-children') }))
    .filter((c) => !SKIP_CATS.has(c.name));
  if (!cats.length) throw new Error(`${s.name}: 找不到分類選單`);

  // key → 櫃位；同一品牌在多個分類出現時，記下第一個子類
  const shops = new Map<string, { building: string; floor: string; name: string; cat: string }>();
  const noFloor = new Set<string>();
  for (const c of [...cats.filter((c) => !c.parent), ...cats.filter((c) => c.parent)]) {
    for (let page = 1; page <= 30; page++) {
      const html = await getText(`${base}?cat=${c.id}${page > 1 ? `&paged=${page}` : ''}`);
      const titles = [...html.matchAll(/class="title-text">([^<]*)</g)].map((m) => m[1]);
      for (const raw of titles) {
        const p = parseTitle(raw);
        if (!p) {
          noFloor.add(text(raw).replace(/\s+/g, ' '));
          continue;
        }
        for (const spot of p.spots) {
          const key = `${spot.building}|${spot.floor}|${p.name.toUpperCase().replace(/\s+/g, '')}`;
          if (!shops.has(key)) shops.set(key, { ...spot, name: p.name, cat: c.name });
        }
      }
      if (!titles.length || !/class="next page-numbers"/.test(html)) break;
    }
  }

  const buildingIds = [...new Set([...shops.values()].map((x) => x.building))].sort();
  const buildings: ScrapedMall['buildings'] = buildingIds.map((b) => {
    const floorIds = [...new Set([...shops.values()].filter((x) => x.building === b).map((x) => x.floor))].sort(
      (x, y) => floorOrder(x) - floorOrder(y),
    );
    return {
      id: b,
      name: b === 'main' ? s.name : `${b.toUpperCase()}棟`,
      floors: floorIds.map((f) => ({
        id: f,
        label: f,
        shops: [...shops.values()]
          .filter((x) => x.building === b && x.floor === f)
          .map((x) => ({ name: x.name, source_category: x.cat })),
      })),
    };
  });

  // 頁尾：｜電話｜、｜地址｜、｜營業時間｜
  const footer = (label: string) =>
    home.match(new RegExp(`｜${label}｜([\\s\\S]*?)</p>`))?.[1] ?? '';
  const phoneRaw = text(footer('電話')).match(/\(?0\d{1,2}\)?[\s-]?\d{3,4}-?\d{4}/)?.[0] ?? null;
  const phone = phoneRaw
    ? phoneRaw.replace(/^\((0\d{1,2})\)\s*/, '$1-').replace(/^(0\d)(\d{4})(\d{4})$/, '$1-$2-$3')
    : null;
  // 地址只留到第一個「號」（三重店是「60號1樓、62號2樓…」），去郵遞區號，縣市用「台」
  const address =
    text(footer('地址'))
      .replace(/^\d{3,6}/, '')
      .match(/^\S+?號/)?.[0]
      ?.replace(/^臺/, '台') ?? '';
  const hours =
    text(footer('營業時間'))
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join('\n') || null;

  saveRaw('citylink', s.id, {
    address,
    phone,
    hours,
    noFloor: [...noFloor],
    floors: buildings.flatMap((b) => b.floors.map((f) => [`${b.id}/${f.id}`, f.shops.length])),
  });

  const { city, district } = parseAddress(address);
  const n = shops.size;
  const added = mergeMall(
    {
      base: {
        id: s.id,
        name: s.name,
        group: 'citylink',
        type: 'shopping_mall',
        status: 'open',
        city,
        district,
        address,
        geo: null,
        phone,
        website: base,
        opened: null,
        floor_area_ping: null,
        parking: { car: null, motorcycle: null, fee_note: null },
        hours,
        transit: null,
        operator: null,
      },
      sourceUrl: base,
      buildings,
    },
    idx,
  );
  console.log(`${s.name}: ${n} 個櫃位，新增 ${added}`);
}

run(async () => {
  const idx = loadBrandIndex();
  for (const s of STORES) await scrapeStore(s, idx);
});
