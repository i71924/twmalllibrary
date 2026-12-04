// 米平方商場：/shop.php 一頁列出全部店家，<div class="shop-floor">1F</div> 後面 <div class="shop-title">…<span>店名</span>。
import { getText, text } from '../lib/http.ts';
import { floorId, saveShops, type FlatShop } from '../lib/store.ts';
import type { Site } from '../indie.ts';

export default {
  hosts: ['www.m-square.com.tw'],
  async scrape(idx) {
    const html = await getText('http://www.m-square.com.tw/shop.php');
    const shops: FlatShop[] = [];
    for (const m of html.matchAll(/class="shop-floor[^"]*">([^<]+)<\/div>\s*<div class="shop-title">[\s\S]*?<span>([\s\S]*?)<\/span>/g)) {
      const floor = floorId(m[1]);
      // 「天鰻TENMAN (Coming soon)」這類尚未開幕的先不收
      const name = text(m[2]);
      if (floor && name && !/coming soon/i.test(name)) shops.push({ floor, name });
    }
    saveShops('m-square', 'http://www.m-square.com.tw/shop.php', shops, idx);
  },
} satisfies Site;
