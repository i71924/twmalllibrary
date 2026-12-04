// 每週更新的組別：每組對應哪些擷取程式、負責哪些官網（以商場 meta.source_url 的網域判斷）。
// local：官網會擋 GitHub 機房的 IP，只能在本機（台灣家用網路）跑。
export type Job = { scripts: string[]; hosts: string[]; title: string; local?: boolean };

export const JOBS: Record<string, Job> = {
  skm: { scripts: ['skm', 'skmpark'], hosts: ['www.skm.com.tw', 'www.skmpark.com'], title: '新光三越', local: true },
  breeze: { scripts: ['breeze'], hosts: ['www.breeze.com.tw'], title: '微風' },
  sogo: { scripts: ['sogo'], hosts: ['info.sogo.com.tw', 'www.gardencity.com.tw'], title: '遠東SOGO＋Garden City', local: true },
  hanshin: { scripts: ['hanshin'], hosts: ['www.hanshin.com.tw'], title: '漢神' },
  tsrd: { scripts: ['tsrd'], hosts: ['www.tsrd.com.tw'], title: '南紡購物中心' },
  kssogo: { scripts: ['kssogo'], hosts: ['www.kssogo.com.tw'], title: '廣三SOGO' },
  themall: { scripts: ['themall'], hosts: ['www.themall.com.tw'], title: '遠企購物中心' },
  feds: { scripts: ['feds'], hosts: ['www.feds.com.tw'], title: '遠東百貨' },
  mitsui: { scripts: ['mitsui'], hosts: ['www.mitsui-shopping-park.com.tw'], title: '三井' },
  gloria: { scripts: ['gloria'], hosts: ['www.gloriaoutlets.com'], title: '華泰名品城' },
  citylink: { scripts: ['citylink'], hosts: ['www.citylink.tw'], title: 'CITYLINK' },
  landmarkplaza: {
    scripts: ['landmarkplaza'],
    hosts: ['xiaokuaixi.landmarkplaza.com.tw', 'bade.landmarkplaza.com.tw', 'taoyuan.landmarkplaza.com.tw'],
    title: '置地廣場',
  },
  dreammall: { scripts: ['dreammall'], hosts: ['www.dreammall.com.tw'], title: '夢時代' },
  // 迷誠品一般請求會回 403，先在本機跑
  eslite: { scripts: ['eslite'], hosts: ['meet.eslite.com', 'parklane.com.tw'], title: '誠品生活＋勤美誠品', local: true },
  // 獨立商場（2026-12 新增）：scrapers/indie.ts 依序跑 scrapers/indie/ 各站；新增站時要把官網網域加在這裡
  indie: {
    scripts: ['indie'],
    hosts: [
      'dccsquare.com.tw',
      'j-mall.tw',
      'jindong-shoppingmall.com.tw',
      'noke.jutretail.com.tw',
      'parklanes.com.tw',
      'www.att4fun.com.tw',
      'www.dayeh-takashimaya.com.tw',
      'www.dols.com.tw',
      'www.edamall.com.tw',
      'www.esky-mall.com.tw',
      'www.focusquare.com.tw',
      'www.iplaza.com.tw',
      'www.jcpark.com.tw',
      'www.lihpaooutlet.com.tw',
      'www.lunaplaza.com.tw',
      'www.m-square.com.tw',
      'www.metrowalk.com.tw',
      'www.niceplaza.com.tw',
      'www.qsquare.com.tw',
      'www.syntrend.com.tw',
      'www.taimall.com.tw',
      'www.taipeimall.com.tw',
      'www.talee.com.tw',
      'www.tigercity.com.tw',
      'www.twglobalmall.com',
    ],
    title: '獨立商場',
  },
};
