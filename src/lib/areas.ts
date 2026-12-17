// 預設商圈（P1-14）：用資料定義，不手寫座標。
// 中心＝錨點商場座標的平均，半徑是直線距離（公里）。範圍內的商場一律以座標即時計算，
// 所以新開的商場、補座標的商場會自動算進去。
import { coverageOf, db, isActive, levelOf, LEVEL_LABEL, openUnits } from './data';
import type { Mall } from './schema';

export type Area = { id: string; name: string; city: string; anchors: string[]; r: number };

export const AREAS: Area[] = [
  { id: 'xinyi', name: '信義計畫區', city: '台北市', anchors: ['skm-taipei-xinyi', 'taipei101', 'breeze-xinyi', 'bellavita'], r: 1 },
  { id: 'east', name: '東區（忠孝復興・忠孝敦化）', city: '台北市', anchors: ['sogo-taipei-zhongxiao', 'sogo-taipei-fuxing', 'mingyao'], r: 1 },
  { id: 'station', name: '台北車站・西門', city: '台北市', anchors: ['skm-taipei-station-front', 'skm-taipei-main-station', 'taipei-mall'], r: 1.5 },
  { id: 'nanxi', name: '南西・中山', city: '台北市', anchors: ['skm-taipei-nanxi', 'eslite-nanxi'], r: 1 },
  { id: 'dazhi', name: '大直', city: '台北市', anchors: ['miramar', 'noke', 'chunplace'], r: 1 },
  { id: 'nangang', name: '南港車站', city: '台北市', anchors: ['citylink-nangang', 'globalmall-nangang'], r: 1.5 },
  { id: 'banqiao', name: '板橋新板特區', city: '新北市', anchors: ['feds-banqiao-mega-city', 'globalmall-banqiao'], r: 1 },
  { id: 'qingpu', name: '桃園青埔', city: '桃園市', anchors: ['gloria-outlets', 'landmark-taoyuan'], r: 1.5 },
  { id: 'hsinchu', name: '新竹巨城', city: '新竹市', anchors: ['feds-hsinchu-big-city'], r: 1.5 },
  { id: 'qiqi', name: '台中七期', city: '台中市', anchors: ['skm-taichung', 'feds-taichung-top-city', 'tigercity'], r: 1.5 },
  { id: 'tainan', name: '台南中西區', city: '台南市', anchors: ['feds-tainan-park', 'hayashi', 'skm-tainan-place', 'focus-tainan'], r: 1.5 },
  { id: 'arena', name: '高雄巨蛋', city: '高雄市', anchors: ['hanshin-arena'], r: 1 },
  { id: 'zuoying', name: '高雄左營高鐵', city: '高雄市', anchors: ['skm-kaohsiung-zuoying', 'globalmall-zuoying'], r: 1 },
  { id: 'sanduo', name: '高雄三多商圈', city: '高雄市', anchors: ['skm-kaohsiung-sanduo', 'sogo-kaohsiung'], r: 1 },
  { id: 'harbor', name: '高雄亞洲新灣區・夢時代', city: '高雄市', anchors: ['dream-mall', 'mld'], r: 1.5 },
];

/** 兩點直線距離（公里），瀏覽器端用同一個公式 */
export function km(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function areaCenter(a: Area): [number, number] {
  const { malls } = db();
  const g = a.anchors.map((id) => {
    const m = malls.find((x) => x.id === id);
    if (!m?.geo) throw new Error(`預設商圈 ${a.id} 的錨點商場 ${id} 不存在或沒有座標`);
    return m.geo;
  });
  return [Number((g.reduce((s, x) => s + x[0], 0) / g.length).toFixed(5)), Number((g.reduce((s, x) => s + x[1], 0) / g.length).toFixed(5))];
}

/** 範圍內的營業中商場（含櫃位尚未收錄的），和商圈頁瀏覽器端的算法相同 */
export function areaStats(a: Area) {
  const c = areaCenter(a);
  const inside: Mall[] = db().malls.filter((m) => isActive(m) && m.geo && km(c, m.geo) <= a.r);
  const listed = inside.filter((m) => coverageOf(m) === 'listed');
  return {
    center: c,
    malls: inside.length,
    listed: listed.length,
    partial: listed.filter((m) => levelOf(m) === 'partial').length,
    pending: inside.length - listed.length,
    units: listed.reduce((n, m) => n + openUnits(m).length, 0),
    pendingNames: inside.filter((m) => coverageOf(m) !== 'listed').map((m) => `${m.name}（${LEVEL_LABEL[levelOf(m)]}）`),
  };
}
