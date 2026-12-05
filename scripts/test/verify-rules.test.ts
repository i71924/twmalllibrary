// ai-verify 判定規則的測試。執行：npm test
// 案例都來自 2026-12-05 PR #316／#317 查核報告（PR316_PR317 修正建議）。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { norm, tierOf, type Sources } from '../lib/evidence.ts';
import { contradiction, dupFinder, dupKey, oneEditApart, otherBrandFinder, quoteRelevance } from '../lib/verify-rules.ts';

const src: Sources = {
  official: ['abroadens.com.tw'],
  mall: ['qsquare.com.tw', 'edamall.com.tw', 'ctee.com.tw'], // 假設某商場資料把新聞稿網址填成網站
  brandSites: ['toyselect.me', 'ctee.com.tw'],
  gov: [],
  news: ['ctee.com.tw', 'udn.com'],
  blocked: ['facebook.com'],
};

test('新聞網域不會因為被填成網站就變成官網', () => {
  assert.equal(tierOf('https://www.ctee.com.tw/news/20230620700733-431207', src), 'news');
});

test('商場官網與品牌官網分開標', () => {
  assert.equal(tierOf('https://www.qsquare.com.tw/food-detail.php', src), 'mall');
  assert.equal(tierOf('https://www.edamall.com.tw/brand/page/48', src), 'mall');
  assert.equal(tierOf('https://www.toyselect.me/', src), 'official');
  assert.equal(tierOf('https://www.abroadens.com.tw/', src), 'official');
  assert.equal(tierOf('https://www.uniqlo.com/tw/', src, ['uniqlo']), 'brand-domain');
  assert.equal(tierOf('https://www.facebook.com/x', src), 'blocked');
  assert.equal(tierOf('https://example.org/', src), 'unknown');
});

const brands = [
  { id: 'gohiking', names: ['GOHIKING'], category: 'sports.outdoor' },
  { id: 'blackyak', names: ['BLACKYAK'], category: 'sports.outdoor' },
  { id: '原燒', names: ['原燒', 'Oh my!原燒'], category: 'food.restaurant' },
  { id: 'naan-stop', names: ['Naan Stop'], category: 'food.casual' },
];
const others = (id: string) => otherBrandFinder(brands, [id]);

test('引文只講同頁其他品牌時不採用（GOHIKING／BLACKYAK）', () => {
  const page = norm('GOHIKING是以地球環保為中心概念的複合式戶外用品專賣店。專門引進韓國第一戶外品牌，機能性服飾品牌BLACKYAK');
  const r = quoteRelevance(page, '機能性服飾品牌BLACKYAK', ['GOHIKING'], others('gohiking'), false);
  assert.equal(r.ok, false);
  const ok = quoteRelevance(page, 'GOHIKING是以地球環保為中心概念的複合式戶外用品專賣店', ['GOHIKING'], others('gohiking'), false);
  assert.equal(ok.ok, true);
});

test('促銷、兌換文案不採用（Oh my!原燒 的房卡優惠）', () => {
  const page = norm('Oh my!原燒 4F ┃ 特色餐廳 出示晶英房卡消費套餐即可兌換「霜降松板豬」乙份');
  const r = quoteRelevance(page, '出示晶英房卡消費套餐即可兌換「霜降松板豬」乙份', ['Oh my!原燒'], others('原燒'), false);
  assert.equal(r.ok, false);
});

test('引文前文有品牌名稱時採用（商場頁「品牌名稱＋介紹」）', () => {
  const page = norm('FALKE 在全球時尚與專業襪履領域享有盛譽，以頂級材質聞名');
  const r = quoteRelevance(page, '在全球時尚與專業襪履領域享有盛譽', ['FALKE'], () => null, false);
  assert.equal(r.ok, true);
});

test('引文只講經營團隊時不採用（Naan Stop 的番紅花團隊）', () => {
  const page = norm('美食街介紹 ' + '其他店家介紹文字'.repeat(30) + '番紅花團隊——用心傳遞印度料理靈魂的團隊');
  const r = quoteRelevance(page, '番紅花團隊——用心傳遞印度料理靈魂的團隊', ['Naan Stop'], others('naan-stop'), false);
  assert.equal(r.ok, false);
});

test('品牌名稱在引文後方（同一筆 API 資料）時採用', () => {
  const page = norm('intro 鐵三角Audio-Technica全系列商品齊備，只待您來試聽鑑賞 MySound用當代最前端的聲學科技');
  assert.equal(quoteRelevance(page, '鐵三角Audio-Technica全系列商品齊備', ['My Sound'], () => null, false).ok, true);
});

test('引文前後都沒提到品牌時不採用', () => {
  const page = norm('某品牌介紹 ' + '其他店家介紹文字'.repeat(80) + '提供最完善的影視聽設備' + '其他店家'.repeat(80));
  assert.equal(quoteRelevance(page, '提供最完善的影視聽設備', ['CSEmart正成購物'], () => null, false).ok, false);
});

test('品牌自己的網站：整頁都在講這個品牌', () => {
  const r = quoteRelevance(norm('設計師手機殼、3C配件專賣'), '設計師手機殼、3C配件專賣', ['TOYSELECT'], () => null, true);
  assert.equal(r.ok, true);
});

test('證據互相矛盾：女性上班族 vs 男性上班族（CUMAR）', () => {
  const c = contradiction([
    { url: 'https://www.edamall.com.tw/brand/page/135', quote: '來自義大利的CUMAR是為了21-35歲的女性上班族所打造的品牌' },
    { url: 'https://www.lihpaooutlet.com.tw/Brand/Details/156', quote: '來自義大利的CUMAR是為了21-35歲的男性上班族所打造的品牌' },
  ]);
  assert.ok(c && c.includes('女性') && c.includes('男性'));
  assert.equal(contradiction([{ url: 'a', quote: '提供男女鞋款' }, { url: 'b', quote: '女鞋專賣' }]), null);
  assert.ok(contradiction([{ url: 'a', quote: '呈現在寢具床品' }, { url: 'b', quote: '百年品牌服飾' }]));
});

test('名稱只差一個字', () => {
  assert.ok(oneEditApart('GIORGIDVARALLI', 'GIORGIOVARALLI'));
  assert.ok(oneEditApart('KHUNRIKON', 'KUHNRIKON'));
  assert.ok(!oneEditApart('GIORGIOARMANI', 'GIORGIOVARALLI'));
});

test('重複鍵：店型字尾與常見寫法', () => {
  assert.equal(dupKey('7-11'), dupKey('7-ELEVEN'));
  assert.equal(dupKey('全家便利商店'), dupKey('全家便利超商'));
  assert.equal(dupKey('萊爾富超商'), dupKey('萊爾富便利商店'));
  assert.equal(dupKey('Haidilao Hot Pot海底撈'), dupKey('Haidilao海底撈'));
  assert.equal(dupKey('JUN MAN'), dupKey('JUN MEN'));
  assert.equal(dupKey('八色烤肉mini台北101店'), dupKey('八色烤肉'));
  assert.equal(dupKey('MAGY GROUP'), dupKey('MAGY'));
  assert.notEqual(dupKey('誠品書店'), '');
});

test('疑似重複偵測', () => {
  const all = [
    { id: 'gashapon萬代扭蛋店', names: ['GASHAPON萬代扭蛋店'], category: 'entertainment.hobby' },
    { id: 'gbo', names: ['GBO 萬代官方扭蛋專賣店'], category: null },
    { id: 'gashapon-bandai-official-shop', names: ['Gashapon Bandai Official shop'], category: null },
    { id: 'giorgio-varalli', names: ['GIORGIO VARALLI'], category: 'fashion.apparel' },
    { id: 'giorgid-varalli', names: ['GIORGID VARALLI'], category: null },
    { id: 'fila', names: ['FILA'], category: 'sports.sportswear' },
    { id: 'fila-kids', names: ['FILA KIDS'], category: null },
    { id: '金安德森', names: ['金安德森'], category: 'home.bedding' },
    { id: '金安德森皮件', names: ['金安德森皮件'], category: null },
  ];
  const find = dupFinder(all);
  const ids = (id: string, cat: string) => find(id, all.find((b) => b.id === id)!.names, cat).map((d) => d.id);
  assert.ok(ids('gashapon-bandai-official-shop', 'entertainment.hobby').includes('gashapon萬代扭蛋店'));
  assert.ok(ids('giorgid-varalli', 'fashion.apparel').includes('giorgio-varalli'));
  // 副牌、不同產品線（分類不同）不算重複
  assert.deepEqual(ids('fila-kids', 'kids.kidswear'), []);
  assert.deepEqual(ids('金安德森皮件', 'fashion.bags'), []);
});
