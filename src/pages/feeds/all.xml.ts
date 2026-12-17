// 全站 RSS：近 90 天全部正式異動（項目數＝近期異動頁的正式事件數）
import type { APIRoute } from 'astro';
import { officialEvents, rss } from '../../lib/feeds';

export const GET: APIRoute = () => rss({ kind: 'all', title: '全站', page: '/updates/' }, officialEvents());
