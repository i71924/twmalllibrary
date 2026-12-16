// 櫃位異動事件分類（P0-2）。資料裡只有每個櫃位的 first_seen／closed_on，這裡把它們還原成「事件」：
//
//   新進 new、撤櫃 closed、館內移櫃 move、改名 rename、快閃 popup、整層異動 floor、
//   資料補錄 backfill（待確認）、官網下架 delisted（待確認）、改名候選（rename＋待確認）
//
// 判定順序（同一個櫃位只會歸到一類）：
//   0. 人工指定（data/event-overrides.yaml，依櫃位 uid）
//   1. 首次收錄（initialDates）不是事件，另外統計
//   2. 同館一撤一進、相隔 ≤21 天：同主品牌同樓層＝改名；同主品牌不同樓層＝移櫃；
//      不同品牌但同樓層、名稱相近＝改名候選（待確認）
//   3. 名稱含快閃、期間限定、特賣、展售、車展、POP UP 等＝快閃（上架與下架合成一筆）
//   4. 同館同樓層同日 ≥10 櫃、且占該層一半以上＝整層異動（整層撤櫃／整層進駐）
//   5. 同館同日新出現 ≥5 櫃、同日撤櫃不到三分之一，或出現在原本沒有櫃位的樓層＝資料補錄（待確認）
//   6. 同一主品牌同日在 ≥3 館撤櫃＝官網下架（待確認，合成一筆並註明影響店數）
//   7. 其餘：新進、撤櫃。進駐 30 天內就撤櫃的標「短期進駐，待複查」
// 待確認的事件不算進新進／撤櫃的正式數字。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { similarNames } from '../../scrapers/lib/match.ts';
import { db, initialDates } from './data';
import type { Mall, Unit } from './schema';

export type EventType = 'new' | 'closed' | 'move' | 'rename' | 'popup' | 'floor' | 'backfill' | 'delisted';
export const EVENT_LABEL: Record<EventType, string> = {
  new: '新進',
  closed: '撤櫃',
  move: '館內移櫃',
  rename: '改名',
  popup: '快閃・期間限定',
  floor: '整層異動',
  backfill: '資料補錄',
  delisted: '官網下架',
};
export const EVENT_ICON: Record<EventType, string> = { new: '🎉', closed: '👋', move: '🔀', rename: '✏️', popup: '⚡', floor: '🏗', backfill: '📥', delisted: '❓' };

type Loc = { mall: Mall; floor: string; fkey: string; u: Unit };
export type UnitEvent = {
  type: EventType;
  /** pending＝待確認，不算進正式數字 */
  pending: boolean;
  /** 事件日：新進＝第一次在官網看到的檢查日；撤櫃＝確認撤櫃日（連續兩週不見） */
  date: string;
  /** 撤櫃時：最後一次在官網看到的日期（實際撤櫃在這之後） */
  lastSeen?: string;
  mall: Mall;
  floor: string;
  name: string;
  brandId: string;
  /** 移櫃、改名：原本的位置與名稱 */
  from?: { floor: string; name: string };
  /** 快閃：已結束的下架日 */
  endedOn?: string | null;
  /** 整層異動、官網下架：包含的櫃位 */
  rows?: { mall: Mall; floor: string; name: string; brandId: string }[];
  /** 整層異動：撤櫃或進駐 */
  dir?: 'in' | 'out';
  /** 旗標：短期進駐待複查、人工更正 */
  flags: string[];
  note?: string;
};

const POPUP = /快閃|期間限定|限定店|限時|特賣|特販|展售|車展|巡迴|POP[\s-]?UP|試營運/i;
const PAIR_DAYS = 21;
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
/** 名稱相近：共用規則（similarNames），或同長度 ≥3 字只差一個字（「壐品鱻」與「璽品鱻」） */
function nearName(a: string, b: string) {
  if (similarNames(a, b)) return true;
  const x = [...a.normalize('NFKC').replace(/\s+/g, '')];
  const y = [...b.normalize('NFKC').replace(/\s+/g, '')];
  return x.length >= 3 && x.length === y.length && x.filter((c, i) => c !== y[i]).length === 1;
}

type Override = { uid: string; type: EventType | 'ignore'; pending?: boolean; note?: string };
function overrides() {
  const f = path.resolve(process.cwd(), 'data/event-overrides.yaml');
  const list = (fs.existsSync(f) ? (YAML.parse(fs.readFileSync(f, 'utf8')) ?? []) : []) as Override[];
  return new Map(list.map((o) => [o.uid, o]));
}

let cache: UnitEvent[] | null = null;
/** 全部時間的異動事件（新的在前） */
export function allEvents(): UnitEvent[] {
  if (cache) return cache;
  const { malls, brandById } = db();
  const master = (id: string) => brandById.get(id)?.parent ?? id;
  const ov = overrides();
  const out: UnitEvent[] = [];
  const closesForDelist: { l: Loc; date: string }[] = [];

  for (const mall of malls) {
    const multi = mall.buildings.length > 1;
    const all: Loc[] = mall.buildings.flatMap((b) =>
      b.floors.flatMap((f) => f.units.map((u) => ({ mall, u, floor: multi ? `${b.name} ${f.label}` : f.label, fkey: `${b.id}|${f.id}` }))),
    );
    const bulk = initialDates(mall);
    let adds = all.filter((l) => !bulk.has(l.u.first_seen));
    // 商場歇業當天全部撤櫃不是事件
    let closes = all.filter((l) => l.u.closed_on && !(mall.status === 'closed' && l.u.closed_on === mall.closed_on));
    const ev = (type: EventType, l: Loc, date: string, extra: Partial<UnitEvent> = {}): UnitEvent => ({
      type,
      pending: false,
      date,
      mall,
      floor: l.floor,
      name: l.u.name_raw,
      brandId: l.u.brands[0],
      flags: [],
      ...extra,
    });

    // 0. 人工指定
    for (const l of [...adds, ...closes]) {
      const o = ov.get(l.u.uid);
      if (!o) continue;
      adds = adds.filter((x) => x !== l);
      closes = closes.filter((x) => x !== l);
      if (o.type !== 'ignore')
        out.push(ev(o.type, l, l.u.closed_on && o.type === 'closed' ? l.u.closed_on : l.u.first_seen, { pending: !!o.pending, flags: ['人工判定'], note: o.note }));
    }

    // 2. 一撤一進配對
    const usedA = new Set<Loc>();
    const usedC = new Set<Loc>();
    const pairs: [Loc, Loc, 'rename' | 'move' | 'cand'][] = [];
    for (const kind of ['rename', 'move', 'cand'] as const)
      for (const c of closes) {
        if (usedC.has(c)) continue;
        const a = adds.find(
          (a) =>
            !usedA.has(a) &&
            a.u.uid !== c.u.uid &&
            days(a.u.first_seen, c.u.closed_on!) <= PAIR_DAYS &&
            (kind === 'rename'
              ? master(a.u.brands[0]) === master(c.u.brands[0]) && a.fkey === c.fkey
              : kind === 'move'
                ? master(a.u.brands[0]) === master(c.u.brands[0]) && a.fkey !== c.fkey
                : a.fkey === c.fkey && nearName(a.u.name_raw, c.u.name_raw)),
        );
        if (!a) continue;
        usedA.add(a);
        usedC.add(c);
        pairs.push([c, a, kind]);
      }
    for (const [c, a, kind] of pairs)
      out.push(
        ev(kind === 'move' ? 'move' : 'rename', a, a.u.first_seen, {
          pending: kind === 'cand',
          from: { floor: c.floor, name: c.u.name_raw },
          note: kind === 'cand' ? '同樓層名稱相近，但原本不是同一品牌，請確認是不是同一家改名' : undefined,
        }),
      );
    adds = adds.filter((a) => !usedA.has(a));
    closes = closes.filter((c) => !usedC.has(c));

    // 2b. 還沒撤櫃的舊寫法：同樓層 21 天內另有一櫃名稱只差一點點（官網改了寫法，舊的要兩週後才會撤櫃）
    for (const a of [...adds]) {
      const twin = all.find((o) => o !== a && o.fkey === a.fkey && !o.u.closed_on && o.u.first_seen < a.u.first_seen && days(o.u.first_seen, a.u.first_seen) <= PAIR_DAYS + 60 && nearName(o.u.name_raw, a.u.name_raw));
      if (!twin) continue;
      out.push(ev('rename', a, a.u.first_seen, { pending: true, from: { floor: twin.floor, name: twin.u.name_raw }, note: `同樓層已有「${twin.u.name_raw}」，可能是官網改了寫法，舊的那筆還沒撤櫃` }));
      adds = adds.filter((x) => x !== a);
    }

    // 3. 快閃：上架算一筆，下架併在同一筆
    for (const a of adds.filter((a) => POPUP.test(a.u.name_raw))) out.push(ev('popup', a, a.u.first_seen, { endedOn: a.u.closed_on }));
    for (const c of closes.filter((c) => POPUP.test(c.u.name_raw) && bulk.has(c.u.first_seen))) out.push(ev('popup', c, c.u.closed_on!, { endedOn: c.u.closed_on, note: '首次收錄時就在，這天下架' }));
    adds = adds.filter((a) => !POPUP.test(a.u.name_raw));
    closes = closes.filter((c) => !POPUP.test(c.u.name_raw));

    // 4. 整層異動
    const floorSize = (fkey: string, date: string) => all.filter((l) => l.fkey === fkey && l.u.first_seen <= date && (!l.u.closed_on || l.u.closed_on >= date)).length;
    for (const [dir, list, dateOf] of [
      ['out', closes, (l: Loc) => l.u.closed_on!],
      ['in', adds, (l: Loc) => l.u.first_seen],
    ] as const) {
      const groups = new Map<string, Loc[]>();
      for (const l of list) groups.set(`${l.fkey}|${dateOf(l)}`, [...(groups.get(`${l.fkey}|${dateOf(l)}`) ?? []), l]);
      for (const [k, rows] of groups) {
        const date = k.split('|')[2];
        if (rows.length < 10 || rows.length < floorSize(rows[0].fkey, date) * 0.5) continue;
        out.push({
          ...ev('floor', rows[0], date),
          name: `${rows[0].floor} 整層${dir === 'out' ? '撤櫃' : '進駐'}`,
          dir,
          rows: rows.map((r) => ({ mall, floor: r.floor, name: r.u.name_raw, brandId: r.u.brands[0] })),
          note: dir === 'out' ? '可能是樓層改裝' : '可能是改裝後重新開幕，或官網新增整層資料',
        });
        const set = new Set(rows);
        if (dir === 'out') closes = closes.filter((l) => !set.has(l));
        else adds = adds.filter((l) => !set.has(l));
      }
    }

    // 5. 資料補錄（待確認）
    const knownFloors = (fkey: string, date: string) => all.some((l) => l.fkey === fkey && l.u.first_seen < date);
    const addsByDate = new Map<string, Loc[]>();
    for (const a of adds) addsByDate.set(a.u.first_seen, [...(addsByDate.get(a.u.first_seen) ?? []), a]);
    for (const [date, rows] of addsByDate) {
      const closedSameDay = closes.filter((c) => c.u.closed_on === date).length;
      const burst = rows.length >= 5 && closedSameDay < rows.length / 3;
      for (const a of rows)
        if (burst || !knownFloors(a.fkey, date)) {
          out.push(ev('backfill', a, date, { pending: true, note: burst ? `同一天在這個商場新出現 ${rows.length} 櫃，比較像官網補上資料` : '出現在原本沒有收錄櫃位的樓層' }));
          adds = adds.filter((x) => x !== a);
        }
    }

    // 7. 新進
    for (const a of adds) out.push(ev('new', a, a.u.first_seen));
    for (const c of closes) closesForDelist.push({ l: c, date: c.u.closed_on! });
  }

  // 6. 官網下架（同主品牌同日 ≥3 館撤櫃）
  const byBrandDate = new Map<string, { l: Loc; date: string }[]>();
  for (const x of closesForDelist) {
    const k = `${master(x.l.u.brands[0])}|${x.date}`;
    byBrandDate.set(k, [...(byBrandDate.get(k) ?? []), x]);
  }
  for (const list of byBrandDate.values()) {
    const mallsN = new Set(list.map((x) => x.l.mall.id)).size;
    if (mallsN >= 3) {
      const b = brandById.get(master(list[0].l.u.brands[0]))!;
      out.push({
        type: 'delisted',
        pending: true,
        date: list[0].date,
        mall: list[0].l.mall,
        floor: '',
        name: b.name,
        brandId: b.id,
        rows: list.map((x) => ({ mall: x.l.mall, floor: x.l.floor, name: x.l.u.name_raw, brandId: x.l.u.brands[0] })),
        flags: [],
        note: `同一天在 ${mallsN} 個商場的官網消失，可能是品牌撤出、也可能是官網調整，待確認`,
      });
      continue;
    }
    for (const { l, date } of list) {
      const bulk = initialDates(l.mall);
      const short = !bulk.has(l.u.first_seen) && days(l.u.first_seen, date) <= 30;
      out.push({
        type: 'closed',
        pending: false,
        date,
        lastSeen: l.u.last_seen,
        mall: l.mall,
        floor: l.floor,
        name: l.u.name_raw,
        brandId: l.u.brands[0],
        flags: short ? ['短期進駐，待複查'] : [],
        note: short ? `${l.u.first_seen} 才出現，${Math.round(days(l.u.first_seen, date))} 天就不見，可能是官網暫時漏列` : undefined,
      });
    }
  }
  return (cache = out.sort((a, b) => b.date.localeCompare(a.date) || a.mall.name.localeCompare(b.mall.name, 'zh-Hant')));
}

/** 近 N 天的事件 */
export function recentEvents(sinceDays = 90) {
  const cutoff = new Date(Date.now() - sinceDays * 864e5).toISOString().slice(0, 10);
  return { cutoff, events: allEvents().filter((e) => e.date >= cutoff) };
}
