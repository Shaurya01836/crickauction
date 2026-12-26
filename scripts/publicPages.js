import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import assert from 'node:assert/strict';
import { publicPages } from '../src/lib/publicPages.js';

const template = readFileSync('dist/index.html', 'utf8');
const origin = 'https://crickauction.in';
const urls = [...readFileSync('dist/sitemap.xml', 'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
assert.deepEqual(urls.sort(), Object.keys(publicPages).map(path => origin + path).sort());
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const links = Object.entries(publicPages).map(([path, [title]]) =>
  `<a href="${path}">${escape(title.split(' | ')[0])}</a>`
).join(' · ');

const organizationSchema = {
  '@type': 'Organization',
  '@id': `${origin}/#organization`,
  name: 'CrickAuction',
  url: `${origin}/`,
  logo: `${origin}/favicon.svg`,
  sameAs: ['https://github.com/Shaurya01836/crickauction']
};

const ogImages = {
  '/mini-games/blind-ranking': '/og-blind-ranking.jpg',
  '/mini-games/franchise-roulette': '/og-franchise-roulette.jpg',
  '/mini-games/stat-duel': '/og-stat-duel.jpg',
  '/mini-games/stat-auction': '/og-stat-auction.jpg',
  '/mini-games/stat-ladder': '/og-stat-ladder.jpg',
};

for (const [path, [title, description, ...paragraphs]] of Object.entries(publicPages)) {
  const url = origin + path;
  const pageName = title.split(' | ')[0];
  const isHome = path === '/';
  const isGame = isHome || path.startsWith('/mini-games');
  const ogImage = ogImages[path] ? `${origin}${ogImages[path]}` : `${origin}/og-image.png?v=3`;
  const primarySchema = isGame
    ? {
        '@type': 'WebApplication',
        name: isHome ? 'CrickAuction' : pageName,
        url,
        description,
        image: ogImages[path] ? `${origin}${ogImages[path]}` : origin + '/og-image.png',
        applicationCategory: 'GameApplication',
        operatingSystem: 'All',
        browserRequirements: 'Requires JavaScript',
        publisher: { '@id': organizationSchema['@id'] },
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'INR' }
      }
    : {
        '@type': 'WebPage',
        name: pageName,
        url,
        description,
        publisher: { '@id': organizationSchema['@id'] }
      };
  const schema = isHome
    ? { '@context': 'https://schema.org', '@graph': [organizationSchema, primarySchema] }
    : { '@context': 'https://schema.org', ...primarySchema };
  const html = template.replaceAll(escape(publicPages['/'][0]), escape(title))
    .replaceAll(escape(publicPages['/'][1]), escape(description))
    .replaceAll(origin + '/"', url + '"')
    .replaceAll(`${origin}/og-image.png?v=3`, ogImage)
    .replace(/(<meta property="og:image:width" content=")\d+(")/, ogImages[path] ? '$11344$2' : '$&')
    .replace(/(<meta property="og:image:height" content=")\d+(")/, ogImages[path] ? '$1756$2' : '$&')
    .replace('</head>', `<script data-game-schema type="application/ld+json">${JSON.stringify(schema)}</script></head>`)
    .replace('<div id="root"></div>', `<div id="root"><main data-seo-fallback style="max-width:44rem;margin:4rem auto;padding:1rem;line-height:1.6">
      <h1>${escape(pageName)}</h1>
      ${[description, ...paragraphs].map(text => `<p>${escape(text)}</p>`).join('')}
      <noscript>Enable JavaScript to open the full site and play.</noscript>
      <nav>${links}</nav></main></div>`);
  assert.ok(
    html.includes(`rel="canonical" href="${url}"`) &&
    html.includes(`<title>${escape(title)}</title>`) &&
    html.includes('application/ld+json') &&
    html.includes('<h1>')
  );
  const file = path === '/' ? 'dist/index.html' : `dist${path}.html`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}
