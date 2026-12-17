// 比較頁分享預覽用（P2-15）：可比較商場的 id → [名稱, 營業中櫃位數]。
// worker/index.ts 收到 /compare/?a=&b= 時讀這個小檔，把分享預覽的標題換成「A vs B」。
import type { APIRoute } from 'astro';
import { coverageOf, db, isActive, openUnits } from '../lib/data';

export const GET: APIRoute = () => {
  const out: Record<string, [string, number]> = {};
  for (const m of db().malls) if (isActive(m) && coverageOf(m) === 'listed') out[m.id] = [m.name, openUnits(m).length];
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
