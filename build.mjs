// Builds public/en/ and public/es/ from src/*.html + i18n/*.json. No dependencies: `node build.mjs`.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const LOCALES = [
  { code: 'en', dir: 'en', overlay: null },
  { code: 'es-CO', dir: 'es', overlay: 'es-CO.json' },
];
const PAGES = ['index.html', 'workout.html', '404.html'];
const DEFAULT = LOCALES[0];
const ORIGIN = 'https://myg-bot.blue-whale-labs.workers.dev'; // hreflang needs absolute URLs

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const strings = Object.fromEntries(LOCALES.map((l) => [l.code, JSON.parse(read(`i18n/${l.code}.json`))]));

// Every locale must have every key the default has, or the page ships half-translated.
for (const l of LOCALES) for (const part of ['page', 'js']) {
  const missing = Object.keys(strings[DEFAULT.code][part]).filter((k) => !(k in strings[l.code][part]));
  if (missing.length) throw new Error(`i18n/${l.code}.json ${part} is missing: ${missing.join(', ')}`);
}

// Clean URLs: Cloudflare serves /es/workout for workout.html (and redirects the .html form).
const pageUrl = (l, page) => `${ORIGIN}/${l.dir}/${page === 'index.html' ? '' : page.replace('.html', '')}`;

for (const l of LOCALES) {
  mkdirSync(new URL(`public/${l.dir}/`, import.meta.url), { recursive: true });
  const other = LOCALES.find((x) => x !== l);
  for (const page of PAGES) {
    const alternates = [
      ...LOCALES.map((x) => `  <link rel="alternate" hreflang="${x.code}" href="${pageUrl(x, page)}">`),
      `  <link rel="alternate" hreflang="x-default" href="${pageUrl(DEFAULT, page)}">`,
    ].join('\n');
    const config = JSON.stringify({ lang: l.code, overlay: l.overlay, t: strings[l.code].js }).replace(/</g, '\\u003c');
    const vars = {
      ...strings[l.code].page,
      lang: l.code,
      dir: l.dir,
      alternates,
      i18n: `<script type="application/json" id="i18n">${config}</script>`,
      switch_href: pageUrl(other, page).slice(ORIGIN.length),
      switch_lang: other.code,
    };
    const html = read(`src/${page}`).replace(/\{\{(\w+)\}\}/g, (_, k) => {
      if (!(k in vars)) throw new Error(`src/${page}: no string for {{${k}}} in ${l.code}`);
      return vars[k];
    });
    writeFileSync(new URL(`public/${l.dir}/${page}`, import.meta.url), html);
  }
}

// Root: send each visitor to their language (saved choice first, then the browser's).
writeFileSync(new URL('public/index.html', import.meta.url), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>myG</title>
${LOCALES.map((x) => `  <link rel="alternate" hreflang="${x.code}" href="${pageUrl(x, 'index.html')}">`).join('\n')}
  <link rel="alternate" hreflang="x-default" href="${pageUrl(DEFAULT, 'index.html')}">
  <script>
    const dirs = ${JSON.stringify(LOCALES.map((x) => x.dir))};
    const saved = (document.cookie.match(/(?:^|; )lang=(\\w+)/) || [])[1];
    const browser = (navigator.languages || [navigator.language]).map((x) => x.slice(0, 2)).find((x) => dirs.includes(x));
    location.replace('/' + (dirs.includes(saved) ? saved : browser || '${DEFAULT.dir}') + '/');
  </script>
</head>
<body>
  ${LOCALES.map((x) => `<a href="/${x.dir}/" hreflang="${x.code}">${x.code === 'en' ? 'English' : 'Español'}</a>`).join(' · ')}
</body>
</html>
`);
// Paths outside /en/ and /es/ get the default language's 404 (Cloudflare serves the nearest 404.html).
writeFileSync(new URL('public/404.html', import.meta.url), read(`public/${DEFAULT.dir}/404.html`));
console.log(`Built ${LOCALES.length * PAGES.length} pages + root redirect.`);
