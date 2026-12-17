// RSS 異動訂閱（P1-11）：依商場、品牌、縣市、集團、業種各一個 RSS。
// 內容＝近期異動頁的「正式事件」（近 90 天，P0-2 分類），待確認的事件不推。
// 全站 RSS 的項目數＝近期異動頁的正式事件數（建置時 check-numbers 對帳）。
import { CITY_ORDER, db, isActive, masterCategory, masterOf, ownerOf } from './data';
import { EVENT_ICON, EVENT_LABEL, recentEvents, type UnitEvent } from './events';
import type { Mall } from './schema';

const SITE = 'https://twmalllibrary.i71924.workers.dev';
export const FEED_DAYS = 90;

export const officialEvents = () => recentEvents(FEED_DAYS).events.filter((e) => !e.pending);

/** 事件牽涉的主品牌（整層異動看每一櫃） */
const brandsOf = (e: UnitEvent) => [...new Set([e.brandId, ...(e.rows ?? []).map((r) => r.brandId)].filter(Boolean).map(masterOf))];
const inCat = (code: string, c: string | null | undefined) => !!c && (c === code || c.startsWith(code + '.'));

export type Scope = { kind: 'all' | 'mall' | 'brand' | 'city' | 'group' | 'category'; id: string; title: string; page: string; match: (e: UnitEvent) => boolean };

export function scopes() {
  const { malls, brandById, conglomerates, categories } = db();
  const shown = malls.filter((m) => m.status !== 'planned');
  const groupOf = (m: Mall) => ownerOf(m).conglomerate?.id ?? null;
  const cityList = CITY_ORDER.filter((c) => malls.some((m) => m.city === c && isActive(m)));
  // 品牌：每個主品牌都有（現在沒異動，以後有了才會推）
  const masters = db().brands.filter((b) => !b.parent);
  const out: Scope[] = [
    ...shown.map((m) => ({ kind: 'mall' as const, id: m.id, title: m.name, page: `/malls/${m.id}/`, match: (e: UnitEvent) => e.mall.id === m.id })),
    ...masters.map((b) => ({ kind: 'brand' as const, id: b.id, title: b.name, page: `/brands/${b.id}/`, match: (e: UnitEvent) => brandsOf(e).includes(b.id) })),
    ...cityList.map((c) => ({ kind: 'city' as const, id: c, title: c, page: `/malls/?city=${encodeURIComponent(c)}`, match: (e: UnitEvent) => e.mall.city === c })),
    ...conglomerates.map((g) => ({ kind: 'group' as const, id: g.id, title: g.name, page: `/groups/${g.id}/`, match: (e: UnitEvent) => groupOf(e.mall) === g.id })),
    ...categories.flatMap((c) => [c, ...c.children]).map((c) => ({
      kind: 'category' as const,
      id: c.code,
      title: c.name,
      page: `/categories/${c.code}/`,
      match: (e: UnitEvent) => brandsOf(e).some((id) => inCat(c.code, brandById.get(id)?.category ?? masterCategory(id))),
    })),
  ];
  return out;
}

export const KIND_LABEL: Record<Scope['kind'], string> = { all: '全站', mall: '商場', brand: '品牌', city: '縣市', group: '集團', category: '業種' };
export const feedUrl = (kind: Scope['kind'], id = '') => (kind === 'all' ? '/feeds/all.xml' : `/feeds/${kind}/${encodeURIComponent(id)}.xml`);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rfc822 = (d: string) => new Date(d + 'T00:00:00+08:00').toUTCString();

function item(e: UnitEvent) {
  const where = `${e.mall.name} ${e.floor}`;
  const title =
    e.type === 'move' ? `${EVENT_LABEL[e.type]}：${e.name}（${e.mall.name} ${e.from?.floor} → ${e.floor}）`
    : e.type === 'rename' ? `${EVENT_LABEL[e.type]}：${e.from?.name} → ${e.name}（${where}）`
    : e.type === 'floor' ? `${EVENT_LABEL[e.type]}：${where}・${e.dir === 'out' ? '撤櫃' : '進駐'} ${e.rows?.length ?? 0} 櫃`
    : `${EVENT_LABEL[e.type]}：${e.name}（${where}）`;
  const desc = [
    `${EVENT_ICON[e.type]} ${title}`,
    e.type === 'closed' && e.lastSeen ? `最後一次在官網看到：${e.lastSeen}` : '',
    e.rows?.length ? `包含：${e.rows.map((r) => r.name).join('、')}` : '',
    e.note ?? '',
    `日期是本站每週檢查官網的確認日。`,
  ].filter(Boolean).join('<br/>');
  const guid = `${e.type}|${e.mall.id}|${e.floor}|${e.name}|${e.date}`;
  return `<item><title>${esc(title)}</title><link>${SITE}/malls/${e.mall.id}/</link><guid isPermaLink="false">${esc(guid)}</guid><pubDate>${rfc822(e.date)}</pubDate><category>${esc(EVENT_LABEL[e.type])}</category><description>${esc(desc)}</description></item>`;
}

export function rss(scope: Pick<Scope, 'kind' | 'title' | 'page'>, events: UnitEvent[]) {
  const name = scope.kind === 'all' ? '全站櫃位異動' : `${scope.title}的櫃位異動`;
  const body = events.map(item).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${esc(name)}｜台灣商場一站查</title>
<link>${SITE}${scope.kind === 'all' ? '/updates/' : esc(scope.page)}</link>
<description>${esc(`近 ${FEED_DAYS} 天的正式異動（新進、撤櫃、館內移櫃、改名、快閃、整層異動），待確認的不列入。每週更新。`)}</description>
<language>zh-TW</language>
<ttl>1440</ttl>
${body}
</channel></rss>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
