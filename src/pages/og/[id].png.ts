// 分享預覽圖（Facebook、LINE 用的 og:image）：每個商場一張 1200×630，另有一張全站通用（site.png）。
import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { db } from '../../lib/data';
import { mallArtSvg } from '../../lib/mallArt';

export function getStaticPaths() {
  return [
    ...db().malls.map((m) => ({ params: { id: m.id }, props: { seed: m.id, type: m.type } })),
    { params: { id: 'site' }, props: { seed: 'twmalllibrary', type: 'shopping_mall' } },
  ];
}

export const GET: APIRoute = async ({ props }) => {
  const svg = mallArtSvg(props.seed, props.type, 'width="1200" height="630"');
  const png = await sharp(Buffer.from(svg)).resize(1200, 630).png({ compressionLevel: 9 }).toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
