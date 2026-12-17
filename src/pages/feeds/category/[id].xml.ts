// 依category訂閱的 RSS（見 lib/feeds.ts）
import type { APIRoute } from 'astro';
import { officialEvents, rss, scopes, type Scope } from '../../../lib/feeds';

export function getStaticPaths() {
  const ev = officialEvents();
  return scopes()
    .filter((s) => s.kind === 'category')
    .map((s) => ({ params: { id: s.id }, props: { scope: s, events: ev.filter(s.match) } }));
}
export const GET: APIRoute = ({ props }) => rss(props.scope as Scope, props.events);
