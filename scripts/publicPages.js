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

for (const [path, [title, description, ...paragraphs]] of Object.entries(publicPages)) {
  const url = origin + path;
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'CrickAuction', url, description,
    image: origin + '/og-image.png',
    applicationCategory: 'GameApplication', operatingSystem: 'All',
    browserRequirements: 'Requires JavaScript',
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'INR' }
  };
  const html = template.replaceAll(escape(publicPages['/'][0]), escape(title))
    .replaceAll(escape(publicPages['/'][1]), escape(description))
    .replaceAll(origin + '/"', url + '"')
    .replace('</head>', path === '/' ? `<script data-game-schema type="application/ld+json">${JSON.stringify(schema)}</script></head>` : '</head>')
    .replace('<div id="root"></div>', `<div id="root"><main data-seo-fallback style="max-width:44rem;margin:4rem auto;padding:1rem;line-height:1.6">
      <h1>${escape(title.split(' | ')[0])}</h1>
      ${[description, ...paragraphs].map(text => `<p>${escape(text)}</p>`).join('')}
      <noscript>Enable JavaScript to open the full site and play.</noscript>
      <nav>${links}</nav></main></div>`);
  assert.ok(html.includes(`rel="canonical" href="${url}"`) && html.includes(`<title>${escape(title)}</title>`) && html.includes('<h1>'));
  const file = path === '/' ? 'dist/index.html' : `dist${path}.html`;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}
