// Build de SEO do gruponxdigital.com
// ------------------------------------------------------------
// Roda no GitHub Actions a cada push na main (ver .github/workflows/deploy.yml).
// Não altera os arquivos-fonte: gera a versão publicada em ./_site
//
// O que faz em cada página exportada do Claude Design (<x-dc>):
//  1. Abre a página num Chrome headless e captura o HTML já renderizado.
//  2. Publica esse HTML pronto dentro de <div id="dc-prerender"> — robôs que
//     não executam JavaScript (ChatGPT, Perplexity, Claude, Bing etc.) leem o
//     conteúdo final, e o visitante vê a página na hora, antes do React.
//  3. Move <helmet> (title, meta, canonical, JSON-LD) para o <head> de verdade.
//  4. Guarda o template original num <script type="text/x-dc-template"> para o
//     runtime do Claude Design montar a página normalmente (nada muda no visual).
//  5. Carrega React do próprio site (/vendor) com defer, em vez do unpkg.
//  6. Converte imagens pesadas para WebP no tamanho em que aparecem.
//  6b. Reserva o espaço de cada imagem (aspect-ratio) para a página não "pular".
//  7. Serve a fonte Inter do próprio site (pré-carregada, sem "pulo" de layout).
//  7b. Põe em toda página pública o troca-idioma PT/ES/EN (tools/i18n-head.html).
//  8. Aplica noindex/títulos do tools/seo.config.json, injeta Schema.org
//     (tools/schema.json + Service + BreadcrumbList), gera sitemap.xml e llms-full.txt.

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { chromium } from 'playwright';
import sharp from 'sharp';

const ROOT = process.cwd();
const OUT = path.join(ROOT, '_site');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/seo.config.json'), 'utf8'));
const schemaOrg = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/schema.json'), 'utf8'));
const SITE = cfg.site.replace(/\/$/, '');
const TODAY = new Date().toISOString().slice(0, 10);

const EXCLUDE_TOP = new Set(['.git', '.github', 'node_modules', 'tools', '_site', 'package.json', 'package-lock.json', 'SEO.md', 'README.md']);

// ---------- utilidades ----------
const log = (...a) => console.log('[build]', ...a);
function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }
function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (src === ROOT && EXCLUDE_TOP.has(e.name)) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d);
    else if (e.isFile()) fs.copyFileSync(s, d);
  }
}
function walkHtml(dir, base = dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (dir === base && EXCLUDE_TOP.has(e.name)) continue;
    if (e.name === 'vendor') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkHtml(p, base, acc);
    else if (e.name.endsWith('.html')) acc.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return acc;
}
// arquivo -> caminho limpo da URL (como o GitHub Pages serve)
function urlPathFor(rel) {
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return '/' + rel.slice(0, -'/index.html'.length);
  return '/' + rel.replace(/\.html$/, '');
}
function gitDate(rel) {
  try {
    const d = execSync(`git log -1 --format=%cs -- "${rel}"`, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return d || TODAY;
  } catch { return TODAY; }
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const jsonLd = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

// ---------- servidor estático (mesmas regras do GitHub Pages) ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.gif': 'image/gif' };
function serve(dir) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let f = path.join(dir, p);
      const tries = [f, f + '.html', path.join(f, 'index.html')];
      const hit = tries.find((t) => t.startsWith(dir) && fs.existsSync(t) && fs.statSync(t).isFile());
      if (!hit) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(hit).toLowerCase()] || 'application/octet-stream' });
      fs.createReadStream(hit).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

// ---------- extração no navegador ----------
async function renderPage(page, url) {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => {
    const r = document.getElementById('dc-root');
    return r && r.children.length > 0 && r.innerText.trim().length > 50;
  }, null, { timeout: 30000 });
  try { await page.waitForLoadState('networkidle', { timeout: 8000 }); } catch {}
  // rola a página inteira para disparar conteúdo que aparece no scroll
  await page.evaluate(async () => {
    const step = Math.max(400, innerHeight * 0.8);
    for (let y = 0; y < document.body.scrollHeight; y += step) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
    scrollTo(0, 0);
  });
  await page.waitForTimeout(900);
  return page.evaluate(() => {
    const root = document.getElementById('dc-root');
    const clone = root.cloneNode(true);
    clone.querySelectorAll('script, noscript, .sc-logic-error').forEach((n) => n.remove());
    // iframes (ex.: mapa) entram só depois que o React monta, para não carregar duas vezes
    clone.querySelectorAll('iframe').forEach((f) => {
      const d = document.createElement('div');
      d.setAttribute('style', f.getAttribute('style') || '');
      d.setAttribute('data-iframe-placeholder', f.getAttribute('title') || '');
      f.replaceWith(d);
    });
    const snapshot = clone.innerHTML;

    // tamanhos reais em que cada imagem aparece (para gerar WebP no tamanho certo)
    const sizes = [];
    root.querySelectorAll('[src]').forEach((el) => {
      const src = el.getAttribute('src');
      if (!src || /^data:|^https?:/i.test(src)) return;
      const w = el.getBoundingClientRect().width;
      sizes.push({ src, w: Math.round(w) });
    });
    // candidata a LCP: maior imagem visível na primeira dobra
    let hero = null, best = 0;
    root.querySelectorAll('img[src]').forEach((im) => {
      const r = im.getBoundingClientRect();
      if (r.top < innerHeight && r.bottom > 0 && r.width * r.height > best && r.width >= 160) { best = r.width * r.height; hero = im.getAttribute('src'); }
    });

    // texto da página em markdown simples (para llms-full.txt)
    const md = [];
    const skip = (el) => el.closest('header, nav, footer, form, [aria-hidden="true"]');
    const seen = new Set();
    root.querySelectorAll('h1, h2, h3, h4, p, li, summary, details > div, blockquote').forEach((el) => {
      if (skip(el)) return;
      if (el.tagName === 'LI' && el.querySelector('li')) return;
      const t = el.innerText.replace(/\s+/g, ' ').trim();
      if (!t || t.length < 2 || seen.has(t)) return;
      if (getComputedStyle(el).display === 'none') return;
      seen.add(t);
      const tag = el.tagName;
      if (tag === 'H1') md.push('\n# ' + t);
      else if (tag === 'H2') md.push('\n## ' + t);
      else if (tag === 'H3' || tag === 'H4' || tag === 'SUMMARY') md.push('\n### ' + t);
      else if (tag === 'LI') md.push('- ' + t);
      else md.push(t);
    });
    return { snapshot, sizes, hero, md: md.join('\n').trim(), title: document.title };
  });
}

// ---------- transformações de HTML ----------
function stripTag(html, re) { return html.replace(re, ''); }

function cleanHelmet(h, up, rel) {
  const o = cfg.overrides[up] || {};
  // fora: keywords (o Google ignora), viewport duplicado, JSON-LD antigo da empresa (é reinjetado)
  h = stripTag(h, /<meta\s+name=["']keywords["'][^>]*>\s*/gi);
  h = stripTag(h, /<meta\s+name=["']viewport["'][^>]*>\s*/gi);
  h = stripTag(h, /<script type="application\/ld\+json" id="ld-(org|site)">[\s\S]*?<\/script>\s*/gi);
  if (o.title) {
    if (/<title>[\s\S]*?<\/title>/i.test(h)) h = h.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(o.title)}</title>`);
    else h = `<title>${esc(o.title)}</title>\n` + h;
    h = h.replace(/(<meta\s+property=["']og:title["']\s+content=")[^"]*/i, `$1${esc(o.title)}`);
    h = h.replace(/(<meta\s+name=["']twitter:title["']\s+content=")[^"]*/i, `$1${esc(o.title)}`);
  }
  if (o.description) {
    if (/<meta\s+name=["']description["'][^>]*>/i.test(h)) h = h.replace(/(<meta\s+name=["']description["']\s+content=")[^"]*/i, `$1${esc(o.description)}`);
    else h = `<meta name="description" content="${esc(o.description)}">\n` + h;
    // a mesma descrição vale para quando o link é compartilhado (WhatsApp, LinkedIn, Facebook…)
    h = h.replace(/(<meta\s+property=["']og:description["']\s+content=")[^"]*/i, `$1${esc(o.description)}`);
    h = h.replace(/(<meta\s+name=["']twitter:description["']\s+content=")[^"]*/i, `$1${esc(o.description)}`);
  }
  if (o.canonical && !/rel=["']canonical["']/i.test(h)) h = `<link rel="canonical" href="${SITE}${o.canonical}">\n` + h;
  const robots = cfg.noindex[up];
  if (robots) {
    if (/<meta\s+name=["']robots["'][^>]*>/i.test(h)) h = h.replace(/<meta\s+name=["']robots["'][^>]*>/i, `<meta name="robots" content="${robots}">`);
    else h = `<meta name="robots" content="${robots}">\n` + h;
  }
  // scripts externos do helmet (ex.: image-slot.js) não precisam travar a renderização
  h = h.replace(/<script\s+src=(["'])([^"']+)\1\s*><\/script>/gi, '<script defer src=$1$2$1></script>');
  return h;
}

function headInfo(html) {
  const canon = (html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i) || [])[1] || null;
  const robots = (html.match(/<meta\s+name=["']robots["']\s+content=["']([^"']+)["']/i) || [])[1] || '';
  const title = ((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
  const desc = (html.match(/<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i) || [])[1] || '';
  return { canon, robots, noindex: /noindex/i.test(robots), title, desc };
}

function extraSchema(up, info, existing = '') {
  const blocks = [schemaOrg];
  const clean = (info.title || '').replace(/\s*[|–-]\s*NX Digital\s*$/i, '').trim();
  // a página já traz BreadcrumbList própria (ex.: Nossa história)? não duplica
  if (up !== '/' && !info.noindex && !/"BreadcrumbList"/.test(existing)) {
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Início', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: clean || up.slice(1), item: SITE + up },
      ],
    });
  }
  // só cria o Service se a página ainda não tiver um próprio (evita duplicar)
  if (cfg.services[up] && !info.noindex && !/"@type"\s*:\s*"Service"/.test(existing)) {
    // no seo.config: "nome" (Brasil todo) ou { name, local: true } (Tubarão e região + Brasil)
    const sv = typeof cfg.services[up] === 'string' ? { name: cfg.services[up] } : cfg.services[up];
    const area = sv.local
      ? [
          { '@type': 'City', name: 'Tubarão', containedInPlace: { '@type': 'State', name: 'Santa Catarina' } },
          ...['Capivari de Baixo', 'Laguna', 'Gravatal', 'Braço do Norte', 'Jaguaruna', 'Imbituba', 'Criciúma'].map((n) => ({ '@type': 'City', name: n })),
          { '@type': 'Country', name: 'Brasil' },
        ]
      : { '@type': 'Country', name: 'Brasil' };
    blocks.push({
      '@context': 'https://schema.org',
      '@type': 'Service',
      '@id': SITE + up + '#servico',
      name: sv.name,
      serviceType: sv.name,
      description: info.desc || undefined,
      url: SITE + up,
      provider: { '@id': SITE + '/#empresa' },
      areaServed: area,
      availableChannel: { '@type': 'ServiceChannel', serviceUrl: SITE + '/fale-com-o-especialista' },
    });
  }
  return blocks.map(jsonLd).join('\n');
}

function lazyImgs(html, hero) {
  return html.replace(/<img\b([^>]*?)(\/?)>/gi, (m, attrs, slash) => {
    const src = (attrs.match(/\ssrc=["']([^"']+)["']/i) || [])[1];
    if (hero && src === hero) {
      return /fetchpriority=/i.test(attrs) ? m : `<img${attrs} fetchpriority="high"${slash}>`;
    }
    let a = attrs;
    if (!/\sloading=/i.test(a)) a += ' loading="lazy"';
    if (!/\sdecoding=/i.test(a)) a += ' decoding="async"';
    return `<img${a}${slash}>`;
  });
}

// ---------- fonte Inter servida pelo próprio site ----------
// Antes a Inter vinha do Google Fonts: o texto aparecia com a fonte do sistema e
// "pulava" quando a Inter chegava (CLS alto no PageSpeed). Agora o arquivo fica no
// próprio domínio, é pré-carregado e há uma fonte de reserva com as medidas da Inter.
// Arquivos: pacote @fontsource-variable/inter (npm), copiados para /fonts no build.
const FONT_SRC = path.join(ROOT, 'node_modules/@fontsource-variable/inter/files');
const FONT_FILES = ['inter-latin-wght-normal.woff2', 'inter-latin-ext-wght-normal.woff2'];
const FONT_HEAD = [
  '<link rel="preload" href="/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>',
  '<style>',
  "@font-face{font-family:'Inter';font-style:normal;font-display:swap;font-weight:100 900;src:url(/fonts/inter-latin-ext-wght-normal.woff2) format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}",
  "@font-face{font-family:'Inter';font-style:normal;font-display:swap;font-weight:100 900;src:url(/fonts/inter-latin-wght-normal.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}",
  // medidas calculadas com @capsizecss/metrics (Inter x Arial)
  "@font-face{font-family:'Inter Fallback';src:local('Arial'),local('Helvetica'),local('Liberation Sans');ascent-override:90.44%;descent-override:22.52%;line-gap-override:0%;size-adjust:107.12%}",
  '</style>',
].join('\n');

function selfHostFont(html) {
  let found = false;
  html = html.replace(/<link\s+rel=["']preconnect["']\s+href=["']https:\/\/fonts\.(?:googleapis|gstatic)\.com["'][^>]*>\s*/gi, '');
  html = html.replace(/<link\b[^>]*fonts\.googleapis\.com\/css2\?family=Inter(?::[^"'&]*)?&(?:amp;)?display=swap["'][^>]*>/gi, () => {
    if (found) return '';
    found = true;
    return FONT_HEAD;
  });
  if (!found) return html;
  // "Inter, ..." -> "Inter, Inter Fallback, ..." em CSS e estilos inline.
  // Sem aspas de propósito: o nome também aparece dentro de strings de JavaScript
  // (ex.: o PDF da proposta em /planos) e aspas ali quebrariam o código.
  return html.replace(/(font-family:\s*)((?:&quot;|['"])?Inter(?:&quot;|['"])?)\s*,/gi, '$1$2,Inter Fallback,');
}

const BOOT_INLINE = `<script>(function(){var t=document.getElementById('dc-tpl');if(!t)return;var d=document.createElement('div');d.innerHTML=t.textContent;var e=d.firstElementChild;t.parentNode.insertBefore(e,t);t.parentNode.removeChild(t);})();</script>`;

function transformDc(src, rel, up, r) {
  const open = /<x-dc(\s[^>]*)?>/.exec(src);
  const closeIdx = src.lastIndexOf('</x-dc>');
  const tplFull = src.slice(open.index + open[0].length, closeIdx);
  const hm = /<helmet>([\s\S]*?)<\/helmet>/.exec(tplFull);
  let helmet = hm ? hm[1] : '';
  let tpl = hm ? tplFull.slice(0, hm.index) + tplFull.slice(hm.index + hm[0].length) : tplFull;
  if (/<\/script/i.test(tpl)) throw new Error(`${rel}: template contém </script>, não dá para embutir`);

  helmet = cleanHelmet(helmet, up, rel);
  const info = headInfo(helmet);
  tpl = lazyImgs(tpl, r.hero);
  const snap = lazyImgs(r.snapshot, r.hero);

  let head = src.slice(0, src.indexOf('</head>'));
  const prefix = '/';
  const bootHead = [
    '<style>x-dc{display:none!important}</style>',
    '<noscript><style>#dc-prerender{visibility:visible!important}</style></noscript>',
    r.hero ? `<link rel="preload" as="image" href="${r.hero}" fetchpriority="high">` : '',
    `<script defer src="${prefix}vendor/react.production.min.js"></script>`,
    `<script defer src="${prefix}vendor/react-dom.production.min.js"></script>`,
    `<script defer src="${prefix}vendor/dc-prerender.js"></script>`,
    `<script defer src="${prefix}support.js"></script>`,
  ].filter(Boolean).join('\n');
  if (!/<script src=["']\.{0,2}\/?support\.js["']><\/script>/.test(head)) throw new Error(`${rel}: não achei o <script src=support.js>`);
  head = head.replace(/<script src=["']\.{0,2}\/?support\.js["']><\/script>/, bootHead);
  // viewport duplicado no head
  let vp = 0;
  head = head.replace(/<meta\s+name=["']viewport["'][^>]*>\s*/gi, (m) => (vp++ ? '' : m));

  const between = src.slice(src.indexOf('</head>'), open.index); // "</head>\n<body>\n"
  const after = src.slice(closeIdx + '</x-dc>'.length);

  const out =
    head +
    '\n<!-- SEO: conteúdo do <helmet> movido para o head pelo tools/build.mjs -->\n' +
    helmet.trim() + '\n' +
    extraSchema(up, info, helmet) + '\n' +
    between +
    // invisível enquanto o HTML ainda está chegando: no celular a ordem visual difere da
    // ordem do código e a página "pulava" durante o carregamento (CLS). Fica visível assim
    // que o pré-render termina de chegar (script logo abaixo); sem JS, o <noscript> do head mostra.
    `<div id="dc-prerender" style="visibility:hidden">${snap}</div>\n` +
    `<script>document.getElementById('dc-prerender').style.visibility='';</script>\n` +
    `<script type="text/x-dc-template" id="dc-tpl">${open[0]}${tpl}</x-dc></script>\n` +
    BOOT_INLINE +
    after;
  return { html: selfHostFont(out), info };
}

function transformPlain(src, up) {
  // páginas fora do Claude Design (ex.: /tour): só ajustes de head
  const o = cfg.overrides[up] || {};
  let h = src;
  if (o.description) h = h.replace(/(<meta\s+name=["']description["']\s+content=")[^"]*/i, `$1${esc(o.description)}`);
  const robots = cfg.noindex[up];
  if (robots && !/<meta\s+name=["']robots["']/i.test(h)) h = h.replace(/<\/title>/i, `</title>\n<meta name="robots" content="${robots}">`);
  const info = headInfo(h);
  if (!/application\/ld\+json/.test(h)) h = h.replace('</head>', extraSchema(up, info, h) + '\n</head>');
  return { html: selfHostFont(h), info };
}

// ---------- espaço reservado para as imagens ----------
// Sem largura/altura, a imagem ocupa 0px até carregar e empurra o resto da página
// (no celular, a foto do topo da home empurrava o texto: CLS 0,395 no PageSpeed).
// Aqui cada <img> local ganha aspect-ratio com a proporção real do arquivo, então o
// navegador já reserva o espaço certo. Não muda o visual depois que a imagem carrega.
const dimCache = new Map();
async function imgDims(abs) {
  if (!dimCache.has(abs)) {
    let d = null;
    try { const m = await sharp(abs).metadata(); if (m.width && m.height) d = [m.width, m.height]; } catch {}
    dimCache.set(abs, d);
  }
  return dimCache.get(abs);
}
async function reserveImgBox(html, rel) {
  const dir = path.dirname(path.join(OUT, rel));
  const tags = [...new Set(html.match(/<img\b[^>]*>/gi) || [])];
  const repl = new Map();
  for (const tag of tags) {
    if (/aspect-ratio/i.test(tag) || /\{\{/.test(tag)) continue;
    const src = (tag.match(/\ssrc=["']([^"']+)["']/i) || [])[1];
    if (!src || /^(https?:|data:|\/\/)/i.test(src)) continue;
    const abs = src.startsWith('/') ? path.join(OUT, src.split(/[?#]/)[0]) : path.resolve(dir, src.split(/[?#]/)[0]);
    if (!abs.startsWith(OUT) || !fs.existsSync(abs) || /\.svg$/i.test(abs)) continue;
    const d = await imgDims(abs);
    if (!d) continue;
    const ar = `aspect-ratio:${d[0]}/${d[1]}`;
    let out;
    if (/\sstyle="/i.test(tag)) out = tag.replace(/\sstyle="([^"]*)"/i, (m, st) => ` style="${st.replace(/;?\s*$/, '')};${ar}"`);
    else out = tag.replace(/^<img\b/i, `<img style="${ar}"`);
    repl.set(tag, out);
  }
  for (const [a, b] of repl) html = html.split(a).join(b);
  return html;
}

// ---------- imagens ----------
async function optimizeImages(pages, sizeMap) {
  const done = new Map(); // abs path -> webp rel ok?
  const refRe = /(["'(])((?:\.{1,2}\/|\/)?(?:[A-Za-z0-9_\-]+\/)*[A-Za-z0-9_\-.]+\.(?:png|jpe?g))(?=["')#?])/gi;
  for (const p of pages) {
    const bodyStart = p.html.indexOf('</head>');
    if (bodyStart < 0) continue;
    let head = p.html.slice(0, bodyStart), body = p.html.slice(bodyStart);
    const dir = path.dirname(path.join(OUT, p.rel));
    const refs = new Set();
    for (const m of body.matchAll(refRe)) refs.add(m[2]);
    // o preload do hero fica no head
    for (const m of head.matchAll(/<link rel="preload" as="image" href="([^"]+)"/g)) refs.add(m[1]);
    for (const ref of refs) {
      const abs = ref.startsWith('/') ? path.join(OUT, ref) : path.resolve(dir, ref);
      if (!abs.startsWith(OUT) || !fs.existsSync(abs)) continue;
      const bytes = fs.statSync(abs).size;
      if (bytes < cfg.imageMinBytes) continue;
      if (!done.has(abs)) {
        const webp = abs.replace(/\.(png|jpe?g)$/i, '.webp');
        if (webp === abs) { log("skip " + abs); done.set(abs, false); continue; }
        const meta = await sharp(abs).metadata();
        const seenW = sizeMap.get(abs) || 0;
        const target = Math.min(meta.width || 4000, seenW ? Math.max(Math.ceil(seenW * 2), 160) : cfg.unknownImageMaxWidth);
        await sharp(abs).resize({ width: target, withoutEnlargement: true }).webp({ quality: 80, effort: 5 }).toFile(webp);
        const nb = fs.statSync(webp).size;
        const ok = nb < bytes * 0.85;
        if (!ok) fs.rmSync(webp);
        done.set(abs, ok);
        log(`img ${path.relative(OUT, abs)} ${Math.round(bytes / 1024)}KB -> ${ok ? Math.round(nb / 1024) + 'KB webp ' + target + 'px' : 'mantida'}`);
      }
      if (done.get(abs)) {
        const nref = ref.replace(/\.(png|jpe?g)$/i, '.webp');
        body = body.split(`"${ref}"`).join(`"${nref}"`).split(`'${ref}'`).join(`'${nref}'`).split(`(${ref})`).join(`(${nref})`);
        head = head.split(`href="${ref}"`).join(`href="${nref}"`);
      }
    }
    p.html = head + body;
  }
}

// ---------- idiomas (PT / ES / EN) ----------
// As páginas são escritas só em português; a tradução fica em assets/nx-i18n-*.json e o
// assets/nx-i18n.js troca os textos no navegador quando a pessoa clica na bandeira.
// Páginas internas e o /tour ficam de fora.
const I18N_FORA = /^\/(planosinterno|planos-suporte|tour|demo)(\/|$)/;
const I18N_ARQS = ['assets/nx-i18n.js', 'assets/nx-i18n-es.json', 'assets/nx-i18n-en.json', 'assets/mascote-correndo.webp'];
const i18nHead = (() => {
  const h = crypto.createHash('sha1');
  for (const f of I18N_ARQS) h.update(fs.readFileSync(path.join(ROOT, f)));
  return fs.readFileSync(path.join(ROOT, 'tools/i18n-head.html'), 'utf8').trim().split('%V%').join(h.digest('hex').slice(0, 8));
})();
function addI18n(html, up) {
  if (I18N_FORA.test(up)) return html;
  return html.replace(/<meta\s+name=["']viewport["'][^>]*>/i, (m) => m + '\n' + i18nHead);
}

// ---------- principal ----------
async function main() {
  rmrf(OUT);
  copyTree(ROOT, OUT);
  fs.mkdirSync(path.join(OUT, 'fonts'), { recursive: true });
  for (const f of FONT_FILES) fs.copyFileSync(path.join(FONT_SRC, f), path.join(OUT, 'fonts', f));
  const all = walkHtml(ROOT).filter((f) => !/^google[0-9a-f]+\.html$/.test(f) && f !== '404.html');
  // Pasta duplicada (x/index.html quando x.html existe): /x/ vira redirecionamento para /x.
  // Assim só a versão principal precisa ser mantida e o Google não vê conteúdo duplicado.
  const dupes = all.filter((f) => f.endsWith('/index.html') && fs.existsSync(path.join(ROOT, f.slice(0, -'/index.html'.length) + '.html')));
  const files = all.filter((f) => !dupes.includes(f));
  for (const rel of dupes) {
    const target = '/' + rel.slice(0, -'/index.html'.length);
    fs.writeFileSync(path.join(OUT, rel), `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>NX Digital</title>` +
      `<link rel="canonical" href="${SITE}${target}"><meta name="robots" content="noindex, follow">` +
      `<meta http-equiv="refresh" content="0; url=${target}">` +
      `<script>location.replace(${JSON.stringify(target)}+location.search+location.hash)</script></head>` +
      `<body><a href="${target}">Continuar</a></body></html>`);
  }
  log(`${dupes.length} pastas duplicadas viraram redirecionamento`);
  const srv = await serve(ROOT);
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'pt-BR' });
  // nada de rede externa no build (analytics, fontes, CDN) — React vem do /vendor
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(base)) return route.continue();
    const m = u.match(/unpkg\.com\/(react|react-dom)@[^/]+\/umd\/([\w.-]+\.js)/);
    if (m) return route.fulfill({ path: path.join(ROOT, 'vendor', m[2]), contentType: 'text/javascript' });
    return route.abort();
  });

  const pages = [];
  const sizeMap = new Map();
  const mdByPath = new Map();
  for (const rel of files) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const up = urlPathFor(rel);
    if (/<x-dc(\s[^>]*)?>/.test(src)) {
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      let r;
      try {
        r = await renderPage(page, base + '/' + rel);
      } catch (e) {
        await page.close();
        throw new Error(`${rel}: falhou ao renderizar (${e.message}) ${errors.join(' | ')}`);
      }
      await page.close();
      const dir = path.dirname(path.join(OUT, rel));
      for (const s of r.sizes) {
        const abs = s.src.startsWith('/') ? path.join(OUT, s.src) : path.resolve(dir, s.src);
        sizeMap.set(abs, Math.max(sizeMap.get(abs) || 0, s.w));
      }
      const { html, info } = transformDc(src, rel, up, r);
      pages.push({ rel, up, html, info });
      if (!rel.endsWith('/index.html') || !mdByPath.has(up)) mdByPath.set(up, { md: r.md, info });
      log(`ok ${rel} (${Math.round(r.snapshot.length / 1024)}KB prerender${errors.length ? ', erros JS: ' + errors.length : ''})`);
    } else {
      const { html, info } = transformPlain(src, up);
      pages.push({ rel, up, html, info });
      log(`ok ${rel} (html comum)`);
    }
  }
  await browser.close();
  srv.close();

  await optimizeImages(pages, sizeMap);
  for (const p of pages) p.html = await reserveImgBox(p.html, p.rel);
  for (const p of pages) p.html = addI18n(p.html, p.up);
  fs.writeFileSync(path.join(OUT, '404.html'), addI18n(fs.readFileSync(path.join(ROOT, '404.html'), 'utf8'), '/404'));
  for (const p of pages) fs.writeFileSync(path.join(OUT, p.rel), p.html);

  // ---------- sitemap.xml ----------
  const urls = new Map();
  for (const p of pages) {
    const { canon, noindex } = p.info;
    if (noindex || !canon) continue;
    if (!canon.startsWith(SITE)) continue;
    const cpath = canon.slice(SITE.length) || '/';
    if (cpath.replace(/\/$/, '') !== p.up.replace(/\/$/, '')) continue;
    const isMain = !p.rel.endsWith('/index.html') || p.rel === 'index.html';
    if (!urls.has(canon) || isMain) urls.set(canon, { loc: canon, lastmod: gitDate(p.rel), up: p.up });
  }
  for (const extra of cfg.sitemapExtra || []) {
    const p = pages.find((x) => x.up === extra);
    if (p && !p.info.noindex && !urls.has(SITE + extra)) urls.set(SITE + extra, { loc: SITE + extra, lastmod: gitDate(p.rel), up: extra });
  }
  const order = (u) => (u.up === '/' ? 0 : cfg.services[u.up] ? 1 : 2);
  const list = [...urls.values()].sort((a, b) => order(a) - order(b) || a.loc.localeCompare(b.loc));
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...list.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`), '</urlset>', ''].join('\n');
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), xml);
  fs.writeFileSync(path.join(OUT, 'sitemap-urls.txt'), list.map((u) => u.loc).join('\n') + '\n');
  log(`sitemap: ${list.length} URLs`);

  // ---------- llms-full.txt ----------
  const intro = fs.existsSync(path.join(ROOT, 'llms.txt')) ? fs.readFileSync(path.join(ROOT, 'llms.txt'), 'utf8').trim() : '';
  const parts = [intro, '\n\n---\n\n# Conteúdo completo das páginas\n'];
  for (const u of list) {
    const m = mdByPath.get(u.up);
    if (!m || !m.md) continue;
    parts.push(`\n\n---\n\nURL: ${u.loc}\nTítulo: ${m.info.title}\nResumo: ${m.info.desc}\n\n${m.md}`);
  }
  fs.writeFileSync(path.join(OUT, 'llms-full.txt'), parts.join('') + '\n');
  log('llms-full.txt gerado');
}

main().catch((e) => { console.error(e); process.exit(1); });
