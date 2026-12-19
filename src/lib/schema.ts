// 資料結構定義（對應 SPEC.md 第 3 節）。所有 data/*.yaml 都會在建置時用這裡驗證。
import { z } from 'zod';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const yearMonth = z.string().regex(/^\d{4}-\d{2}$/);
const review = z.enum(['confirmed', 'pending']);

export const Group = z.object({
  id: z.string(),
  name: z.string(),
  name_en: z.string().optional(),
  website: z.string().url().optional(),
  operator: z.string().optional(),
});

// 來源（P2-17 統一格式）：來源名稱（沒寫時依網域推得）＋連結＋查閱日＋原文或說明
const Source = z.object({ url: z.string().url(), name: z.string().optional(), checked_on: date.optional(), note: z.string().optional() });

/** 商場基本資料欄位的來源：data/sources/malls.yaml（商場 id → 欄位 → 來源）；網址可省略（例如當時未記錄條目網址） */
export const FieldSource = z.object({ url: z.string().url().optional(), name: z.string().optional(), checked_on: date, note: z.string().optional() });
export type FieldSource = z.infer<typeof FieldSource>;
export type SourceRef = { url?: string; name?: string; checked_on?: string; note?: string };

/** 集團（例如遠東集團、新光集團）：data/conglomerates/<id>.yaml */
export const Conglomerate = z.object({
  id: z.string(),
  name: z.string(),
  name_en: z.string().optional(),
  country: z.string().optional(), // 外國集團的國別（品牌端集團，例如萊雅集團：法國）
  aliases: z.array(z.string()).default([]), // 簡稱、英文、俗稱，搜尋用
  website: z.string().url().optional(),
  note: z.string().optional(),
  sources: z.array(Source).default([]),
});

/** 公司（商場營運公司、品牌的台灣經營公司，依公司登記；同一統編只一筆）：data/companies/<id>.yaml */
export const Company = z.object({
  id: z.string(),
  name: z.string(), // 公司登記的完整名稱
  short_name: z.string().optional(),
  tax_id: z.string().regex(/^\d{8}$/).optional(), // 統一編號
  conglomerate: z.string().nullable().default(null),
  aliases: z.array(z.string()).default([]),
  website: z.string().url().optional(),
  note: z.string().optional(),
  // 公司登記現況（經濟部商工登記，經 g0v 公司資料 API 查得），例如「核准設立」
  registry: z
    .object({
      status: z.string(),
      checked_on: date,
      // 董監事所代表的法人（只記法人，不記個人姓名）：seats＝代表席次，of＝董監事總席次
      parents: z.array(z.object({ name: z.string(), tax_id: z.string().nullable().default(null), seats: z.number(), of: z.number() })).default([]),
    })
    .optional(),
  sources: z.array(Source).default([]),
});

export const Unit = z.object({
  uid: z.string(),
  name_raw: z.string().min(1),
  brands: z.array(z.string()).min(1),
  unit_no: z.string().nullable().default(null),
  source_category: z.string().nullable().default(null),
  first_seen: date,
  last_seen: date,
  closed_on: date.nullable().default(null),
  source: z.enum(['scraper', 'manual', 'report']),
});

export const Floor = z.object({
  id: z.string(),
  label: z.string(),
  theme: z.string().nullable().default(null),
  units: z.array(Unit).default([]),
});

export const Building = z.object({
  id: z.string(),
  name: z.string(),
  floors: z.array(Floor),
});

export const Mall = z.object({
  id: z.string(),
  name: z.string(),
  short_name: z.string().optional(),
  aliases: z.array(z.string()).default([]), // 舊名、俗稱、園區名（搜尋用，P0-6）
  group: z.string(),
  type: z.enum(['department_store', 'shopping_mall', 'outlet', 'arcade', 'underground_mall']),
  status: z.enum(['open', 'planned', 'closed', 'renovating']),
  city: z.string(),
  district: z.string().nullable().default(null),
  address: z.string(),
  geo: z.tuple([z.number(), z.number()]).nullable().default(null),
  phone: z.string().nullable().default(null),
  website: z.string().url().nullable(), // 籌備中沒有官網、已歇業官網頁已移除時填 null
  opened: yearMonth.nullable().default(null),
  listed_on: date.nullable().default(null), // 收錄進本站的日期（/updates 的「新收錄商場」）
  closed_on: date.nullable().default(null), // 歇業日（status: closed 時填）
  floor_area_ping: z.number().nullable().default(null),
  parking: z
    .object({ car: z.number().nullable(), motorcycle: z.number().nullable(), fee_note: z.string().nullable() })
    .default({ car: null, motorcycle: null, fee_note: null }),
  hours: z.string().nullable().default(null),
  transit: z.string().nullable().default(null),
  operator: z.string().nullable().default(null),
  company: z.string().nullable().default(null), // 營運公司 id（data/companies）
  // 櫃位尚未收錄的原因（官網只有圖片、有人機驗證…），網站上取代「0 個櫃位」顯示；
  // 部分收錄時寫哪些部分沒收錄
  coverage_note: z.string().nullable().default(null),
  // 收錄完整度的人工判定（null＝依 data.ts 的自動規則）：complete 完整、partial 部分收錄
  coverage_level: z.enum(['complete', 'partial']).nullable().default(null),
  // 多棟商場：地址、停車只代表部分館棟時，寫清楚範圍與其他館棟
  address_note: z.string().nullable().default(null),
  parking_note: z.string().nullable().default(null),
  // 實體關係說明（園區與館、多棟合併的理由），見 docs/ENTITY.md
  entity_note: z.string().nullable().default(null),
  // 商場類型的判定說明：自稱和營運型態不一致、或容易有爭議時寫（見 /about/#types、docs/MALL-TYPES.md）
  type_note: z.string().nullable().default(null),
  // 「台灣第一家」：產業協會等公開來源認定的第一家（例如「都會型購物中心」），title 只寫「第一家」後面的類別
  firsts: z
    .array(z.object({ title: z.string(), note: z.string().nullable().default(null), source: FieldSource }))
    .default([]),
  // 籌備中商場的開幕資訊（P0-5）。查不到的欄位留 null，網站顯示「未公布」，不要猜。
  plan: z
    .object({
      // 預計開幕：YYYY-MM-DD、YYYY-MM、YYYY-Qn 或 YYYY；未公布填 null
      expected_open: z.string().regex(/^\d{4}(-(0[1-9]|1[0-2])(-\d{2})?|-Q[1-4])?$/).nullable().default(null),
      expected_note: z.string().nullable().default(null), // 例如「媒體引述業者公布」「業者目標，尚未公告開幕日」
      developer: z.string().nullable().default(null), // 開發商／營運商
      floor_area: z.string().nullable().default(null), // 照原文口徑寫，例如「總樓地板面積約 6.2 萬坪」
      leasing: z.enum(['recruiting', 'announced', 'unknown']).default('unknown'), // 招商中／已公布進駐品牌／未公布
      leasing_note: z.string().nullable().default(null),
      sources: z.array(Source).default([]),
      verified_on: date, // 最後查證日
    })
    .nullable()
    .default(null),
  buildings: z.array(Building),
  meta: z.object({
    source_url: z.string().url(),
    last_checked: date,
    last_changed: date,
  }),
});

export const Brand = z.object({
  id: z.string(),
  name: z.string().min(1),
  name_zh: z.string().nullable().default(null),
  aliases: z.array(z.string()).default([]),
  category: z.string().nullable().default(null),
  tags: z.array(z.string()).default([]),
  agent: z.string().nullable().default(null), // 舊欄位（未使用），台灣經營公司改記在 company
  // 台灣經營公司（2026-12-18 起）：在台灣實際經營、開發票的法人，指向 data/companies（有統一編號）。
  // operation：subsidiary 外國品牌在台子公司／分公司、distributor 代理商、franchise 加盟或授權總部、own 台灣本土品牌自營。
  company: z.string().nullable().default(null),
  operation: z.enum(['subsidiary', 'distributor', 'franchise', 'own']).nullable().default(null),
  parent_company: z.string().nullable().default(null), // 舊欄位（未使用），品牌擁有者改記在 owner
  owner: z.object({ name: z.string(), country: z.string().nullable().default(null) }).nullable().default(null),
  company_sources: z.array(FieldSource).default([]),
  website: z.string().url().nullable().default(null),
  // 主品牌（P0-1）：子品牌／產品線（例如 CHANEL BEAUTY、NIKE KIDS）指向主品牌 id。
  // 全站品牌數、排行、比較重疊率、招商清單都以主品牌計；只能一層（主品牌本身不能再有 parent）。
  parent: z.string().nullable().default(null),
  review,
});

export const Agent = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(['subsidiary', 'distributor', 'franchisor', 'local']),
  brands: z.array(z.string()),
  sources: z.array(z.object({ url: z.string().url(), note: z.string().optional() })).default([]),
  review,
});

export const CategoryNode = z.object({
  code: z.string(),
  name: z.string(),
  icon: z.string().optional(),
  children: z.array(z.object({ code: z.string(), name: z.string() })).default([]),
});

export type Group = z.infer<typeof Group>;
export type Mall = z.infer<typeof Mall>;
export type Unit = z.infer<typeof Unit>;
export type Brand = z.infer<typeof Brand>;
export type Agent = z.infer<typeof Agent>;
export type Company = z.infer<typeof Company>;
export type Conglomerate = z.infer<typeof Conglomerate>;
export type CategoryNode = z.infer<typeof CategoryNode>;
