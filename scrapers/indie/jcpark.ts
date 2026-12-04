// JC Park：floor.php?sn=<館>&webpage=8 每館一頁，<h3>店名</h3> 後面的 <p> 第一行是樓層（「1F&2F」取第一個）。
import { getText, decode } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

const MALLS: [string, number][] = [['jcpark-xinzhuang', 9], ['jcpark-zhongli', 14], ['jcpark-taoyuan', 13]];

export default {
  hosts: ['www.jcpark.com.tw', 'jcpark.com.tw'],
  async scrape(idx) {
    for (const [id, sn] of MALLS) {
      const url = `http://www.jcpark.com.tw/floor.php?sn=${sn}&webpage=8`;
      const html = await getText(url);
      const shops: FlatShop[] = [];
      for (const m of html.matchAll(/<h3[^>]*>((?:(?!<h3)[\s\S])*?)<\/h3>\s*<(?:p|div)[^>]*>([\s\S]*?)<\/(?:p|div)>/g)) {
        const name = decode(m[1].replace(/<[^>]+>/g, '')).trim().replace(/\s*(?:B\d|\dF)$/, ''); // 官網偶有把樓層黏在店名後（MUSASHIB1）
        const floor = floorId(decode(m[2].replace(/<[^>]+>/g, ' ')).trim().split(/\s|&/)[0]);
        if (floor && name) shops.push({ floor, name });
      }
      saveShops(id, url, shops, idx);
    }
  },
} satisfies Site;
