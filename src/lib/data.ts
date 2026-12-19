// 建置時讀取 data/ 下的 YAML，驗證後建立各種索引。只在伺服器端（建置）執行。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { Agent, Brand, CategoryNode, Company, Conglomerate, Group, Mall, type Unit, FieldSource } from './schema';
import { pct1 } from './format';
import { allEvents } from './events';

const DATA = path.resolve(process.cwd(), 'data');

function loadDir<T>(dir: string, schema: { parse: (x: unknown) => T }): T[] {
  const full = path.join(DATA, dir);
  if (!fs.existsSync(full)) return [];
  return fs
    .readdirSync(full)
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => {
      try {
        return schema.parse(YAML.parse(fs.readFileSync(path.join(full, f), 'utf8')));
      } catch (e) {
        throw new Error(`data/${dir}/${f} 格式錯誤：${e}`);
      }
    });
}

export type Location = {
  mall: Mall;
  building: { id: string; name: string };
  floor: { id: string; label: string };
  unit: Unit;
};

function build() {
  const groups = loadDir('groups', Group);
  const malls = loadDir('malls', Mall).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
  const brands = loadDir('brands', Brand);
  const agents = loadDir('agents', Agent);
  const conglomerates = loadDir('conglomerates', Conglomerate);
  const companies = loadDir('companies', Company);
  const conglomerateById = new Map(conglomerates.map((c) => [c.id, c]));
  const companyById = new Map(companies.map((c) => [c.id, c]));
  for (const c of companies)
    if (c.conglomerate && !conglomerateById.has(c.conglomerate)) throw new Error(`公司 ${c.id} 指向不存在的集團 ${c.conglomerate}`);
  for (const m of malls) if (m.company && !companyById.has(m.company)) throw new Error(`${m.id} 指向不存在的營運公司 ${m.company}`);
  for (const b of brands) if (b.company && !companyById.has(b.company)) throw new Error(`品牌 ${b.id} 指向不存在的台灣經營公司 ${b.company}`);
  const taxSeen = new Map<string, string>();
  for (const c of companies) {
    if (c.tax_id && taxSeen.has(c.tax_id)) throw new Error(`公司 ${c.id} 與 ${taxSeen.get(c.tax_id)} 統編重複（同一統編只能一筆）`);
    if (c.tax_id) taxSeen.set(c.tax_id, c.id);
  }
  // 商場基本資料欄位的來源（P2-17）
  const fieldSources = new Map<string, Record<string, FieldSource>>();
  const fsFile = path.join(DATA, 'sources/malls.yaml');
  if (fs.existsSync(fsFile))
    for (const [id, fields] of Object.entries((YAML.parse(fs.readFileSync(fsFile, 'utf8')) ?? {}) as Record<string, Record<string, unknown>>)) {
      if (!malls.some((m) => m.id === id)) throw new Error(`data/sources/malls.yaml：商場 ${id} 不存在`);
      fieldSources.set(id, Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, FieldSource.parse(v)])));
    }
  const categories = (YAML.parse(fs.readFileSync(path.join(DATA, 'taxonomy/categories.yaml'), 'utf8')) as unknown[]).map(
    (c) => CategoryNode.parse(c),
  );

  const brandById = new Map(brands.map((b) => [b.id, b]));
  for (const b of brands)
    if (b.parent) {
      const p = brandById.get(b.parent);
      if (!p) throw new Error(`品牌 ${b.id} 的主品牌 ${b.parent} 不存在`);
      if (p.parent) throw new Error(`品牌 ${b.id} 的主品牌 ${b.parent} 本身也是子品牌（只能一層）`);
    }
  // 主品牌 → 子品牌
  const childrenOf = new Map<string, string[]>();
  for (const b of brands) if (b.parent) childrenOf.set(b.parent, [...(childrenOf.get(b.parent) ?? []), b.id]);
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const locationsByBrand = new Map<string, Location[]>();

  for (const mall of malls)
    for (const b of mall.buildings)
      for (const f of b.floors)
        for (const unit of f.units) {
          if (unit.closed_on) continue;
          for (const bid of unit.brands) {
            if (!brandById.has(bid)) throw new Error(`${mall.id} 的櫃位 ${unit.uid} 指向不存在的品牌 ${bid}`);
            const list = locationsByBrand.get(bid) ?? [];
            list.push({ mall, building: b, floor: f, unit });
            locationsByBrand.set(bid, list);
          }
        }

  const categoryName = new Map<string, { name: string; icon?: string }>();
  for (const c of categories) {
    categoryName.set(c.code, { name: c.name, icon: c.icon });
    for (const ch of c.children) categoryName.set(ch.code, { name: ch.name, icon: c.icon });
  }

  // 主品牌的據點：自己＋所有子品牌的營業中櫃位
  // （同一櫃位同時掛主品牌與子品牌時只算一次）
  const masterLocations = new Map<string, Location[]>();
  for (const [bid, ls] of locationsByBrand) {
    const m = brandById.get(bid)!.parent ?? bid;
    const list = masterLocations.get(m) ?? [];
    for (const l of ls) if (!list.some((x) => x.unit.uid === l.unit.uid && x.mall.id === l.mall.id)) list.push(l);
    masterLocations.set(m, list);
  }

  return { fieldSources, childrenOf, masterLocations, groups, groupById, malls, brands, brandById, agents, categories, categoryName, locationsByBrand, companies, companyById, conglomerates, conglomerateById };
}

let cache: ReturnType<typeof build> | null = null;
export const db = () => (cache ??= build());

export const openUnits = (mall: Mall) =>
  mall.buildings.flatMap((b) => b.floors.flatMap((f) => f.units.filter((u) => !u.closed_on)));

/**
 * 櫃位收錄狀態：listed＝已收錄櫃位；pending＝營業中但櫃位尚未收錄（不要顯示成「0 個櫃位」，
 * 招商人員會誤讀成空置）；planned／closed＝籌備中、已歇業（含整修中算 listed／pending 同營業中）。
 */
export type Coverage = 'listed' | 'pending' | 'planned' | 'closed';
export const coverageOf = (mall: Mall): Coverage =>
  mall.status === 'planned' ? 'planned' : mall.status === 'closed' ? 'closed' : openUnits(mall).length > 0 ? 'listed' : 'pending';

export const COVERAGE_DEFAULT_NOTE = '官網沒有可擷取的櫃位清單，本站暫時只收錄商場基本資料。';

/**
 * 收錄完整度（P0-4）：已收錄櫃位的商場再分「完整收錄」與「部分收錄」。
 * - 人工判定（商場 yaml 的 coverage_level）優先；
 * - 否則自動：營業中櫃位少於 PARTIAL_MIN，或有館棟一個櫃位都沒有 → 部分收錄。
 * 部分收錄的原因寫在 coverage_note。門檻改這裡，對帳與各頁會一起變。
 */
export const PARTIAL_MIN = 20;
export type Level = 'complete' | 'partial' | 'pending' | 'planned' | 'closed';
export const LEVEL_LABEL: Record<Level, string> = {
  complete: '完整收錄',
  partial: '部分收錄',
  pending: '櫃位尚未收錄',
  planned: '籌備中',
  closed: '已歇業',
};
export function levelOf(mall: Mall): Level {
  const cov = coverageOf(mall);
  if (cov !== 'listed') return cov;
  if (mall.coverage_level) return mall.coverage_level;
  const emptyBuilding = mall.buildings.length > 1 && mall.buildings.some((b) => !b.floors.some((f) => f.units.some((u) => !u.closed_on)));
  return openUnits(mall).length < PARTIAL_MIN || emptyBuilding ? 'partial' : 'complete';
}
export const PARTIAL_DEFAULT_NOTE = `官網的櫃位清單看起來不完整（少於 ${PARTIAL_MIN} 個櫃位，或有館棟沒有櫃位），實際店家可能更多。`;

/**
 * 籌備案開幕資訊（P0-5）。expected_open 可能是 YYYY-MM-DD、YYYY-MM、YYYY-Qn、YYYY。
 * - fmtExpected：顯示用文字；null → 「開幕時間未公布」
 * - expectedKey：排序用（只寫年份的排在該年最後、季排在該季第一個月，未公布排最後）
 * - planStale：最後查證日超過 PLAN_STALE_DAYS 天（以建置當天計）要標「待更新」
 */
export const PLAN_STALE_DAYS = 30;
export const LEASING_LABEL = { recruiting: '招商中', announced: '已公布進駐品牌', unknown: '未公布' } as const;
export function fmtExpected(s: string | null | undefined) {
  if (!s) return '開幕時間未公布';
  const [y, b, d] = s.split('-');
  if (!b) return `預計 ${y} 年`;
  if (b.startsWith('Q')) return `預計 ${y} 年第 ${b[1]} 季`;
  return `預計 ${y} 年 ${Number(b)} 月${d ? ` ${Number(d)} 日` : ''}`;
}
export function expectedKey(s: string | null | undefined) {
  if (!s) return '9999';
  const [y, b, d] = s.split('-');
  if (!b) return `${y}-12-99`;
  if (b.startsWith('Q')) return `${y}-${String(Number(b[1]) * 3 - 2).padStart(2, '0')}-00`;
  return `${y}-${b}-${d ?? '00'}`;
}
export const planAgeDays = (mall: Mall) => (mall.plan ? Math.floor((Date.now() - Date.parse(mall.plan.verified_on)) / 86400000) : null);
export const planStale = (mall: Mall) => mall.status === 'planned' && (!mall.plan || (planAgeDays(mall) ?? 0) > PLAN_STALE_DAYS);

/** 最後成功擷取日距離全站最新檢查日超過 STALE_DAYS 天，就標「資料可能過期」。 */
export const STALE_DAYS = 14;
export const staleDays = (mall: Mall) =>
  Math.round((Date.parse(lastChecked()) - Date.parse(mall.meta.last_checked)) / 86400000);

/** 營業中（含整修中）：全站「商場數」的母體。籌備中、已歇業另計。 */
export const isActive = (m: Mall) => m.status === 'open' || m.status === 'renovating';

/**
 * 數字口徑的標準說法。頁面上每個數字旁邊的口徑說明一律從這裡取，同一個口徑全站同一句話。
 * 對帳腳本 scripts/check-numbers.ts 也以這些口徑為準。
 */
export const SCOPE = {
  active: '營業中（含整修中）的商場，不含籌備中、已歇業',
  all: '全部商場，含營業中、籌備中、已歇業',
  listed: '營業中且已收錄櫃位的商場',
  units: '營業中商場裡營業中的櫃位',
  brands: '目前至少有一個營業中櫃位的主品牌（子品牌併入主品牌；品牌數，不是櫃位數）',
  conglomerates: '旗下有營業中商場的集團',
} as const;

let activeBrandCache: Set<string> | null = null;
/** 至少有一個營業中櫃位（在營業中商場）的品牌 id：品牌總覽、分類、首頁、資料說明共用。 */
export function activeBrandIds() {
  if (activeBrandCache) return activeBrandCache;
  const { brands, locationsByBrand } = db();
  return (activeBrandCache = new Set(brands.filter((b) => locationsByBrand.get(b.id)?.some((l) => isActive(l.mall))).map((b) => b.id)));
}

/** 主品牌 id（子品牌回傳它的主品牌，主品牌回傳自己） */
export const masterOf = (id: string) => db().brandById.get(id)?.parent ?? id;

let activeMasterCache: Set<string> | null = null;
/**
 * 全站「品牌」的母體（P0-1）：有營業中櫃位的主品牌。子品牌（CHANEL BEAUTY、NIKE KIDS）併入主品牌計算，
 * 品牌數、排行、分類、比較重疊率、招商清單都用這個。
 */
export function activeMasterIds() {
  return (activeMasterCache ??= new Set([...activeBrandIds()].map(masterOf)));
}

export type MasterRow = {
  b: Brand;
  /** 主品牌的業種（見 masterCategory） */
  category: string | null;
  /** 營業中商場裡的櫃位（主品牌＋子品牌） */
  locs: Location[];
  /** 營業中商場數 */
  malls: number;
  /** 子品牌 */
  children: Brand[];
  /** 搜尋用：主品牌與子品牌的所有名稱（小寫） */
  search: string;
};
let masterRowsCache: MasterRow[] | null = null;
/** 有營業中櫃位的主品牌清單（品牌總覽、分類、首頁排行、找品牌共用） */
export function masterRows() {
  if (masterRowsCache) return masterRowsCache;
  const { brandById, childrenOf, masterLocations } = db();
  return (masterRowsCache = [...activeMasterIds()].map((id) => {
    const b = brandById.get(id)!;
    const locs = (masterLocations.get(id) ?? []).filter((l) => isActive(l.mall));
    const children = (childrenOf.get(id) ?? []).map((c) => brandById.get(c)!);
    const search = [b, ...children].flatMap((x) => [x.name, x.name_zh, ...x.aliases]).filter(Boolean).join(' ').toLowerCase();
    return { b, category: masterCategory(id), locs, malls: new Set(locs.map((l) => l.mall.id)).size, children, search };
  }));
}

/** 主品牌的業種：主品牌自己的分類；沒有時用子品牌裡最多的分類 */
export function masterCategory(id: string) {
  const { brandById, childrenOf } = db();
  const own = brandById.get(id)?.category;
  if (own) return own;
  const n = new Map<string, number>();
  for (const c of childrenOf.get(id) ?? []) {
    const cat = brandById.get(c)?.category;
    if (cat) n.set(cat, (n.get(cat) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * 全站統計口徑（首頁、商場列表、集團、資料說明等處一律從這裡取數字）：
 * - 商場：營業中（含整修中）的才算「商場」，籌備中、已歇業另計
 * - 櫃位：營業中商場裡營業中的櫃位
 * - 品牌：至少有一個營業中櫃位的品牌
 * - 集團、營運公司：至少有一個營業中商場的才算
 * - 收錄率：已收錄櫃位的商場 ÷ 營業中商場，一位小數
 */
export function siteStats() {
  const { malls, conglomerates, companies } = db();
  const active = malls.filter(isActive);
  const listed = active.filter((m) => coverageOf(m) === 'listed');
  const activeCompanies = new Set(active.map((m) => m.company).filter(Boolean) as string[]);
  const activeCong = new Set(
    companies.filter((c) => activeCompanies.has(c.id) && c.conglomerate).map((c) => c.conglomerate as string),
  );
  return {
    mallsAll: malls.length,
    malls: active.length,
    mallsListed: listed.length,
    mallsComplete: active.filter((m) => levelOf(m) === 'complete').length,
    mallsPartial: active.filter((m) => levelOf(m) === 'partial').length,
    mallsPending: active.length - listed.length,
    mallsPlanned: malls.filter((m) => m.status === 'planned').length,
    mallsClosed: malls.filter((m) => m.status === 'closed').length,
    units: active.reduce((n, m) => n + openUnits(m).length, 0),
    brands: activeMasterIds().size, // 主品牌數（子品牌併入主品牌）
    brandsAll: activeBrandIds().size, // 含子品牌的品牌名稱數
    conglomerates: conglomerates.filter((c) => activeCong.has(c.id)).length,
    companies: activeCompanies.size,
    // 收錄率：已收錄（完整＋部分）÷ 營業中；另外分開給完整、部分、尚未收錄三級
    coverage: pct1(listed.length, active.length),
    coverageComplete: pct1(active.filter((m) => levelOf(m) === 'complete').length, active.length),
    coveragePartial: pct1(active.filter((m) => levelOf(m) === 'partial').length, active.length),
    coveragePending: pct1(active.length - listed.length, active.length),
  };
}

export const floorCount = (mall: Mall) =>
  mall.buildings.reduce((n, b) => n + b.floors.filter((f) => f.units.length > 0).length, 0);

export const MALL_TYPE: Record<Mall['type'], string> = {
  department_store: '百貨公司',
  shopping_mall: '購物中心',
  outlet: 'Outlet',
  arcade: '商店街',
  underground_mall: '地下街',
};

/** 商場類型的定義（/about/#types）。判斷順序就是陣列順序；改定義要同步 docs/MALL-TYPES.md */
export const MALL_TYPE_DEF: { type: Mall['type']; def: string }[] = [
  { type: 'underground_mall', def: '開在地下通道、捷運站或火車站地下層，由一個營運者統一招商，店舖沿著通道排列的商店街。' },
  { type: 'arcade', def: '附設在車站、醫院、辦公大樓等設施裡，由一個營運者統一招商的小型店舖群，以餐飲和日常服務為主，沒有影城、百貨專櫃樓層這類主力設施。' },
  { type: 'outlet', def: '以品牌過季、折扣商品為主的商場，名稱或官網自稱 Outlet。' },
  { type: 'department_store', def: '由百貨公司經營，多數品牌以「專櫃」進駐，樓層依商品類別安排（例如化妝品與精品、女裝、男裝、童裝、美食街各在不同樓層），名稱或官網自稱「百貨」。' },
  {
    type: 'shopping_mall',
    def: '依中華民國購物中心暨商業地產協會（TCSCRE）的定義：由單一開發主體整體規劃、依市場調查配置店家組合、由單一主體統一管理，可同時提供購物、餐飲、休閒、娛樂、文教與生活服務的複合型商業空間。多數店家是獨立店面，常有影城、大型餐飲、親子娛樂等主力設施；名稱常是購物中心、Mall、購物廣場。',
  },
];

/** 購物中心定義的出處；「台灣第一家」也引用同一頁 */
export const TCSCRE_PROFILE = { name: '中華民國購物中心暨商業地產協會（TCSCRE）｜台灣購物中心產業發展', url: 'https://www.tcscre.org/twscdevelopmentprofile' };

export const MALL_STATUS: Record<Mall['status'], string> = {
  open: '營業中',
  planned: '籌備中',
  closed: '已歇業',
  renovating: '整修中',
};

export const CITY_ORDER = [
  '基隆市', '台北市', '新北市', '桃園市', '新竹市', '新竹縣', '苗栗縣', '台中市', '彰化縣', '南投縣',
  '雲林縣', '嘉義市', '嘉義縣', '台南市', '高雄市', '屏東縣', '宜蘭縣', '花蓮縣', '台東縣', '澎湖縣', '金門縣', '連江縣',
];

export const lastChecked = () =>
  db().malls.reduce((max, m) => (m.meta.last_checked > max ? m.meta.last_checked : max), '');

/** 字首分組：英文字母、數字或「中文」 */
export const initialOf = (name: string) => {
  const c = name.normalize('NFKC').trim()[0]?.toUpperCase() ?? '#';
  if (/[A-Z]/.test(c)) return c;
  if (/[0-9]/.test(c)) return '0-9';
  return '中文';
};

/**
 * 業種的全站統一寫法（P1-9）：中類寫成「大類・中類」（時尚服飾・服飾），大類只寫大類。
 * 品牌頁、商場頁、搜尋、匯出都用這個，避免同一個業種在不同頁叫法不同。
 */
export function catLabel(code: string | null | undefined) {
  if (!code) return '尚未分類';
  const { categoryName } = db();
  const top = categoryName.get(code.split('.')[0])?.name;
  const own = categoryName.get(code)?.name;
  return code.includes('.') && top && own ? `${top}・${own}` : own ?? top ?? '尚未分類';
}

/** 集合店、選品店、二手精品（品牌 tags 有 multibrand）：在分類與招商清單裡和單一品牌分開 */
export const MULTIBRAND = 'multibrand';
export const MULTIBRAND_LABEL = '集合店／選品店／二手精品';
export const isMultibrand = (b: { tags: string[] }) => b.tags.includes(MULTIBRAND);

/** 業種大類的代表色（商場頁的業種組成長條圖用） */
export const CATEGORY_COLOR: Record<string, string> = {
  food: '#e0603f',
  fashion: '#4c7fd1',
  jewelry: '#8a5cc2',
  beauty: '#c2477a',
  sports: '#3f8f6b',
  kids: '#d99a2b',
  home: '#a0724a',
  tech: '#2f8c9a',
  grocery: '#7fa83a',
  entertainment: '#5b5fc7',
  service: '#8c8580',
};

/** 商場營業中櫃位的業種組成（依大類），由多到少；未分類的放最後 */
export function categoryMix(mall: Mall) {
  const { brandById, categories } = db();
  const counts = new Map<string, number>();
  const units = openUnits(mall);
  for (const u of units) {
    const top = brandById.get(u.brands[0])?.category?.split('.')[0] ?? '';
    counts.set(top, (counts.get(top) ?? 0) + 1);
  }
  const rows = categories
    .filter((c) => counts.get(c.code))
    .map((c) => ({ code: c.code, name: c.name, icon: c.icon, n: counts.get(c.code)!, color: CATEGORY_COLOR[c.code] ?? '#999' }))
    .sort((a, b) => b.n - a.n);
  const other = counts.get('') ?? 0;
  return { rows, other, total: units.length };
}

/** 商場的營運公司與集團（沒有資料時為 null） */
export const ownerOf = (mall: Mall) => {
  const { companyById, conglomerateById } = db();
  const company = mall.company ? companyById.get(mall.company) ?? null : null;
  const conglomerate = company?.conglomerate ? conglomerateById.get(company.conglomerate) ?? null : null;
  return { company, conglomerate };
};

/** 2026-10-31 → 2026 年 10 月 31 日 */
export const fmtDate = (d: string) => {
  const [y, m, dd] = d.split('-');
  return `${y} 年 ${Number(m)} 月 ${Number(dd)} 日`;
};

/**
 * 「首次收錄」：本站第一次收錄（新商場建檔、擷取程式新增館棟或樓層）時已經在的櫃位，不算新進。
 * 商場最早的 first_seen 當天、收錄日（listed_on）當天以前，或同一天一次出現 ≥ 20 個且 ≥ 當時櫃位 30% 的新櫃位。
 * 其他異動事件的分類在 lib/events.ts。
 */

/** 每個商場「首次收錄」的日期集合，建置時算一次 */
let bulkCache: Map<string, Set<string>> | null = null;
export function initialDates(mall: Mall) {
  if (!bulkCache) {
    bulkCache = new Map();
    for (const m of db().malls) {
      const all = m.buildings.flatMap((b) => b.floors.flatMap((f) => f.units));
      const baseline = all.reduce((x, u) => (u.first_seen < x ? u.first_seen : x), '9999');
      const newByDate = new Map<string, number>();
      for (const u of all) newByDate.set(u.first_seen, (newByDate.get(u.first_seen) ?? 0) + 1);
      const set = new Set<string>();
      for (const [date, n] of newByDate) {
        const before = all.filter((u) => u.first_seen < date && (!u.closed_on || u.closed_on >= date)).length;
        if (date === baseline || (m.listed_on && date <= m.listed_on) || (n >= 20 && n >= before * 0.3)) set.add(date);
      }
      bulkCache.set(m.id, set);
    }
  }
  return bulkCache.get(mall.id) ?? new Set<string>();
}


/**
 * 品牌展店紀錄：這個品牌所有櫃位（含已撤櫃）的進駐／撤櫃事件。
 * 首次收錄的櫃位不算「新進駐」（只知道收錄當時已經在）。本站從 2026-10 開始收錄，更早的開店時間查不到。
 */
export type BrandChange = { date: string; action: 'merge' | 'parent' | 'unparent' | 'split'; from: string; to: string | null; by: string; note?: string };
/** 品牌變更紀錄（data/brand-changes.yaml，新的在最前）與更早只有轉址、沒有日期的合併數 */
export function brandChanges() {
  const f = path.join(DATA, 'brand-changes.yaml');
  const log = ((fs.existsSync(f) ? YAML.parse(fs.readFileSync(f, 'utf8')) : []) ?? []) as BrandChange[];
  const red = YAML.parse(fs.readFileSync(path.join(DATA, 'redirects.yaml'), 'utf8')) ?? {};
  const logged = new Set(log.filter((c) => c.action === 'merge').map((c) => c.from));
  const legacy = Object.keys(red.brands ?? {}).filter((id) => !logged.has(id)).length;
  return { log: [...log].reverse(), legacy };
}

/**
 * 品牌的展店紀錄；主品牌含子品牌的櫃位。事件分類和異動頁相同（lib/events.ts）：
 * 移櫃、改名不算進駐或撤櫃，待確認的（補錄、官網下架）不列。
 */
export function brandHistory(brandId: string) {
  const ids = new Set([brandId, ...(db().childrenOf.get(brandId) ?? [])]);
  const events: { kind: 'open' | 'close' | 'move'; date: string; mall: Mall; floor: string; name: string }[] = [];
  let firstListed = '9999';
  for (const mall of db().malls)
    for (const b of mall.buildings)
      for (const f of b.floors) for (const u of f.units) if (u.brands.some((id) => ids.has(id)) && u.first_seen < firstListed) firstListed = u.first_seen;
  for (const e of allEvents()) {
    if (e.pending) continue;
    if (e.type === 'floor' && e.dir === 'out')
      for (const r of e.rows ?? []) if (ids.has(r.brandId)) events.push({ kind: 'close', date: e.date, mall: r.mall, floor: r.floor, name: r.name });
    if (!ids.has(e.brandId)) continue;
    if (e.type === 'new') events.push({ kind: 'open', date: e.date, mall: e.mall, floor: e.floor, name: e.name });
    if (e.type === 'closed') events.push({ kind: 'close', date: e.date, mall: e.mall, floor: e.floor, name: e.name });
    if (e.type === 'move') events.push({ kind: 'move', date: e.date, mall: e.mall, floor: `${e.from!.floor} → ${e.floor}`, name: e.name });
  }
  events.sort((a, b) => b.date.localeCompare(a.date));
  const cutoff = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const recent = events.filter((e) => e.date >= cutoff);
  return {
    events,
    firstListed: firstListed === '9999' ? null : firstListed,
    opened90: recent.filter((e) => e.kind === 'open').length,
    closed90: recent.filter((e) => e.kind === 'close').length,
  };
}
