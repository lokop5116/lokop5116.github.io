#!/usr/bin/env node
'use strict';
/* Copies the titles/descriptions from the configs into the static <title> and <meta> tags of the pages, and (optionally) the site's address into the
   absolute links social previews need.
   Search engines and social-preview crawlers do not run JavaScript, so they only ever see these static tags.
   Usage (after editing js/config.js):
     node tools/sync-meta.js                          titles, descriptions, the site name and the image's alt text
     node tools/sync-meta.js https://yourname.dev/    the same, plus og:url, canonical and absolute image links (most sites need these
                                                      for the preview picture to show; or put  url: 'https://yourname.dev/'  in SITE and run it plain)
   To redraw the preview picture itself (assets/og-image.png) after renaming: python3 tools/make-og-image.py      */
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// js/config.js is the one file that holds the site's content: run it in an empty scope and take SITE out
const { SITE } = vm.runInNewContext(read('js/config.js') + '\n({ SITE })', {});
const fmt = (text, vars) => String(text).replace(/\{(\w+)\}/g, (whole, key) => key in vars ? vars[key] : whole);   // same as fmt() in js/utils.js
const bg = (read('css/base.css').match(/--bg:\s*([^;}\s]+)/) || [])[1];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const siteUrl = (process.argv[2] || SITE.url || '').replace(/\/?$/, '/');     // '/' alone = not given
const IMAGE = 'assets/og-image.png';

const pages = [
  { file: 'index.html',    title: SITE.title,                              description: SITE.description },
  { file: 'contact.html',  title: `${SITE.contact.title} · ${SITE.title}`,    description: fmt(SITE.contact.description, { name: SITE.name }) },    // same formulas as js/contact.js,
  { file: 'projects.html', title: `${SITE.projects.title} · ${SITE.title}`,   description: fmt(SITE.projects.description, { name: SITE.name }) },   // js/projects.js
  { file: 'terminal.html', title: `${SITE.terminal.title} · ${SITE.title}`,   description: fmt(SITE.terminal.description, { name: SITE.name }) }    // and js/terminal.js
];
const abs = p => siteUrl.length > 1 ? siteUrl + p : p;

for (const { file, title, description } of pages) {
  let html = read(file);
  const rules = [
    [/(<meta name="description" content=")[^"]*(")/,           description],
    [/(<meta property="og:title" content=")[^"]*(")/,          title],
    [/(<meta property="og:description" content=")[^"]*(")/,    description],
    [/(<meta property="og:site_name" content=")[^"]*(")/,      SITE.title],
    [/(<meta property="og:image" content=")[^"]*(")/,          abs(IMAGE)],
    [/(<meta property="og:image:alt" content=")[^"]*(")/,      SITE.name],
    [/(<meta name="twitter:title" content=")[^"]*(")/,         title],
    [/(<meta name="twitter:description" content=")[^"]*(")/,   description],
    [/(<meta name="twitter:image" content=")[^"]*(")/,         abs(IMAGE)],
    [/(<title>)[^<]*(<\/title>)/,                              title],
    ...(bg ? [[/(<meta name="theme-color" content=")[^"]*(")/, bg]] : [])
  ];
  for (const [re, value] of rules) {
    if (!re.test(html)) { console.warn(`${file}: not found:`, re.source.slice(0, 40)); continue; }
    html = html.replace(re, (_, a, b) => a + esc(value) + b);
  }
  if (siteUrl.length > 1) {                                                   // the page's own address: og:url and the canonical link
    const pageUrl = siteUrl + (file === 'index.html' ? '' : file);
    const upsert = (re, tag) => { html = re.test(html) ? html.replace(re, tag) : html.replace(/(<meta property="og:description"[^>]*>\n)/, `$1${tag}\n`); };
    upsert(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${esc(pageUrl)}">`);
    upsert(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${esc(pageUrl)}">`);
  }
  fs.writeFileSync(path.join(root, file), html);
  console.log(`${file} synced (title: "${title}")`);
}
