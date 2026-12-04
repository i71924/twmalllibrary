// 誠品生活（台南、南西、松菸）＋勤美誠品綠園道。
//
// 誠品生活：迷誠品 meet.eslite.com 的門市頁 /tw/tc/store/<門市編號>，「樓層介紹」分頁列出每層的品牌。
//   一般 HTTP 會被擋（403），用 Playwright 開頁面。結構：
//   .floor_intro_menu li[data-id]（樓層名稱）→ .floor_intro_box[data-id]（同一層）
//   每層裡 <p> 是區域主題（如「集當代 Modern Mood」），接著 <ul><li><a href="/tw/tc/cooperationbrand|ourbrand/...">品牌</a>
//   地址、電話、營業時間在 .store-detail 的「地址／服務電話／營業時間」三段。
//
// 勤美誠品綠園道：迷誠品的「誠品生活園道店」只有誠品經營的 2F、3F（約 20 櫃），
//   整座商場改讀勤美自己的官網 parklane.com.tw/guide/（一般 HTTP 就能讀）。
//   頁面分 Fashion／Dining／Living 三區，每區 .floor-nav 的按鈕順序對應 .floor 區塊，
//   .brand 裡 a.name 是品牌、.cat.item 是官網分類。營業時間、電話、地址在頁尾。
import { openPage, visit, closeBrowser } from './lib/browser.ts';
import { getText, run, text } from './lib/http.ts';
import { loadBrandIndex, mergeMall, parseAddress, saveRaw, type ScrapedFloor, type ScrapedMall } from './lib/store.ts';

const MEET = 'https://meet.eslite.com';
const PARKLANE = 'https://parklane.com.tw';

const MEET_STORES = [
  { id: 'eslite-tainan', code: '202502120001', name: '誠品生活台南' },
  { id: 'eslite-nanxi', code: '201808020001', name: '誠品生活南西' },
  { id: 'eslite-songyan', code: '20180220034', name: '誠品生活松菸' },
];

/** 官網樓層名稱 → 本站樓層 id（B1F→B1；南西的 5AF 夾層保留） */
const floorId = (label: string) => label.trim().toUpperCase().replace(/^B(\d+)F$/, 'B$1');
const ORDER = (f: string) => (/^B(\d+)/.test(f) ? -parseInt(f.slice(1)) : parseInt(f) + (/A/.test(f) ? 0.5 : 0));
/** 書店裡的區域（「3F 書店 FORUM」「5F 書店 兒童書區」「3F 音樂館」）與會員服務台不是櫃位 */
const notShop = (name: string) => /^\d+A?F\s/.test(name) || /會員聚所/.test(name);
/** 松菸的區域標題就是樓層名稱（B1F、1F），不算分類 */
const themeOf = (t: string | null) => (t && !/^B?\d+A?F$/i.test(t.trim()) ? t : null);

type Scraped = { floors: ScrapedFloor[]; address: string; phone: string | null; hours: string | null };

async function scrapeMeet(page: Awaited<ReturnType<typeof openPage>>, url: string): Promise<Scraped> {
  await visit(page, url, '.floor_intro_menu li');
  const data = await page.evaluate(() => {
    const clean = (t: string | null | undefined) => (t ?? '').replace(/\s+/g, ' ').trim();
    const floors = [...document.querySelectorAll('.floor_intro_menu li[data-id]')].map((li) => {
      const box = document.querySelector(`.floor_intro_box[data-id="${li.getAttribute('data-id')}"]`);
      const areas: { theme: string | null; names: string[] }[] = [];
      let cur: { theme: string | null; names: string[] } = { theme: null, names: [] };
      for (const el of box ? [...box.children] : []) {
        if (el.tagName === 'P') {
          if (cur.names.length || cur.theme) areas.push(cur);
          cur = { theme: clean(el.textContent) || null, names: [] };
        } else if (el.tagName === 'UL') {
          for (const a of el.querySelectorAll(':scope > li > a[href]')) {
            const n = clean(a.textContent);
            if (n) cur.names.push(n);
          }
        }
      }
      if (cur.names.length) areas.push(cur);
      return { label: clean(li.textContent), areas };
    });
    // 「地址」「服務電話」「營業時間」是 <p> 標題，內容是下一個元素
    const after = (title: string) => {
      const p = [...document.querySelectorAll('.store-detail p')].find((x) => clean(x.textContent) === title);
      const out: string[] = [];
      for (let el = p?.nextElementSibling; el && el.tagName !== 'P'; el = el.nextElementSibling)
        out.push((el as HTMLElement).innerText.trim());
      return out.join('\n').trim();
    };
    return { floors, address: after('地址'), phone: after('服務電話') || null, hours: after('營業時間') || null };
  });
  return {
    floors: data.floors.map((f) => ({
      id: floorId(f.label),
      label: floorId(f.label),
      theme: [...new Set(f.areas.map((a) => themeOf(a.theme)).filter(Boolean))].join('、') || null,
      shops: f.areas.flatMap((a) =>
        a.names.filter((name) => !notShop(name)).map((name) => ({ name, source_category: themeOf(a.theme) })),
      ),
    })),
    address: data.address.split('\n')[0],
    phone: data.phone,
    hours: data.hours,
  };
}

async function scrapeParklane(): Promise<Scraped> {
  const html = await getText(`${PARKLANE}/guide/`);
  const byFloor = new Map<string, ScrapedFloor['shops']>();
  for (const part of html.split(/<div class="content" id="content-/).slice(1)) {
    const area = part.slice(0, part.indexOf('"')); // fashion / dining / living
    const nav = part.slice(part.indexOf('<div class="floor-nav">'), part.indexOf('<div class="floor-list">'));
    const labels = [...nav.matchAll(/<div class="btn">([^<]+)</g)].map((m) => floorId(m[1]));
    part
      .split('<div class="floor">')
      .slice(1)
      .forEach((chunk, i) => {
        const f = labels[i];
        if (!f) return;
        for (const b of chunk.split('<div class="brand">').slice(1)) {
          const name = text(b.match(/<a class="name"[^>]*>([^<]+)<\/a>/)?.[1] ?? '');
          if (!name) continue;
          const cats = [...b.matchAll(/class="cat item">([^<]+)</g)].map((m) => text(m[1]));
          byFloor.set(f, [...(byFloor.get(f) ?? []), { name, source_category: cats.join('、') || area }]);
        }
      });
  }
  const foot = text(html.slice(html.lastIndexOf('Open Hours')).replace(/<\/p>/g, '\n'));
  const hours = [...foot.matchAll(/(週[一二三四五六日][^\n]*?\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})/g)].map((m) => m[1].trim()).join('\n') || null;
  const tel = html.match(/href="tel:(0\d)(\d{4})(\d{4})"/);
  return {
    floors: [...byFloor].map(([id, shops]) => ({ id, label: id, theme: null, shops })),
    address: foot.match(/\d{3,6}\s*(\S+?號)/)?.[1] ?? '',
    phone: tel ? `${tel[1]}-${tel[2]}-${tel[3]}` : null,
    hours,
  };
}

run(async () => {
  const idx = loadBrandIndex();
  const targets: { id: string; name: string; url: string; website: string; get: () => Promise<Scraped> }[] = [];
  const page = await openPage();
  try {
    for (const s of MEET_STORES) {
      const url = `${MEET}/tw/tc/store/${s.code}`;
      targets.push({ id: s.id, name: s.name, url, website: url, get: () => scrapeMeet(page, url) });
    }
    targets.push({ id: 'eslite-parklane', name: '勤美誠品綠園道', url: `${PARKLANE}/guide/`, website: `${PARKLANE}/`, get: scrapeParklane });

    for (const t of targets) {
      const r = await t.get();
      const floors = r.floors.filter((f) => f.shops.length).sort((a, b) => ORDER(a.id) - ORDER(b.id));
      // 地址只留「縣市＋行政區＋路段＋門牌」：去郵遞區號與括號備註、樓層
      const address = r.address
        .replace(/^\d{3,6}/, '')
        .replace(/\s*[（(].*$/, '')
        .replace(/(號)\d+[樓F]$/i, '$1')
        .trim();
      saveRaw('eslite', t.id, { url: t.url, address, phone: r.phone, hours: r.hours, floors: floors.map((f) => [f.id, f.shops.length, f.theme]) });

      const n = floors.reduce((k, f) => k + f.shops.length, 0);
      if (!n) {
        console.log(`${t.name}: 沒有讀到櫃位，略過`);
        continue;
      }
      const { city, district } = parseAddress(address);
      const added = mergeMall(
        {
          base: {
            id: t.id,
            name: t.name,
            group: 'eslite',
            type: 'shopping_mall',
            status: 'open',
            city,
            district,
            address,
            geo: null,
            phone: r.phone,
            website: t.website,
            opened: null,
            floor_area_ping: null,
            parking: { car: null, motorcycle: null, fee_note: null },
            hours: r.hours,
            transit: null,
            operator: null,
          },
          sourceUrl: t.url,
          buildings: [{ id: 'main', name: t.name, floors }],
        },
        idx,
      );
      console.log(`${t.name}: ${n} 個櫃位，新增 ${added}`);
    }
  } finally {
    await closeBrowser();
  }
});
