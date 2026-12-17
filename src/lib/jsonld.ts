// 結構化資料（P2-15，schema.org JSON-LD）：只放頁面上看得到的資料，數字和頁面共用同一個變數。
import type { Mall } from './schema';

const SITE_NAME = '台灣商場一站查';
const abs = (site: URL | undefined, path: string) => new URL(encodeURI(path), site).href;

/** 麵包屑：[[名稱, 路徑], …] */
export const breadcrumb = (site: URL | undefined, items: [string, string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(site, path) })),
});

/** 清單：numberOfItems 一定等於列出的項目數 */
export const itemList = (site: URL | undefined, name: string, items: { name: string; path: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name,
  numberOfItems: items.length,
  itemListElement: items.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, url: abs(site, x.path) })),
});

/** 商場：ShoppingCenter（LocalBusiness 的一種） */
export function mallLd(site: URL | undefined, m: Mall) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ShoppingCenter',
    name: m.name,
    url: abs(site, `/malls/${m.id}/`),
    image: abs(site, `/og/${m.id}.png`),
    address: { '@type': 'PostalAddress', streetAddress: m.address, addressLocality: m.district ?? undefined, addressRegion: m.city, addressCountry: 'TW' },
    ...(m.geo ? { geo: { '@type': 'GeoCoordinates', latitude: m.geo[0], longitude: m.geo[1] } } : {}),
    ...(m.phone ? { telephone: m.phone } : {}),
    ...(m.website ? { sameAs: [m.website] } : {}),
    ...(m.aliases?.length ? { alternateName: m.aliases } : {}),
  };
}

export const websiteLd = (site: URL | undefined, description: string) => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE_NAME,
  url: abs(site, '/'),
  inLanguage: 'zh-Hant-TW',
  description,
});
