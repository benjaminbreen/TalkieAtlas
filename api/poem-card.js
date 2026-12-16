// A found poem as a PNG: 1200×630 for link previews, or size=tall (1080×1350) to save and post.
const fs = require('fs');
const path = require('path');
const {Resvg, initWasm} = require('./_resvg/index.js');
const Verse = require('../public/poems/verse.js');
const fragments = require('../public/poems/fragments.json');
const personas = require('../public/footer-personas.json');

const PUBLIC = path.join(__dirname, '..', 'public');
const fonts = ['Newsreader-400.ttf', 'Newsreader-500.ttf', 'SourceSans3-400.ttf', 'SourceSans3-600.ttf']
  .map(f => fs.readFileSync(path.join(PUBLIC, 'fonts', f)));
const ready = initWasm(fs.readFileSync(path.join(__dirname, '_resvg', 'index_bg.wasm'))).catch(e => { if (!/Already initialized/.test(e.message)) throw e; });
const icons = personas.map(p => p.icon).filter(icon => /^icons\/\d+-\d+-(up|down)\.svg$/.test(icon));

const esc = t => String(t).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
// Average advance of Newsreader text, in ems; used to keep lines and titles inside the card.
const EM = 0.46;

function layout(poem, size, width, height) {
  const lines = poem.stanzas.map(s => s.map(id => fragments[id]).filter(Boolean)).filter(s => s.length);
  const rows = [];
  lines.forEach((stanza, k) => {
    if (k) rows.push(null);
    for (const f of stanza) rows.push(...Verse.rows(f, poem.form, poem.breath, Math.floor(width / (size * EM)) - 2));
  });
  const lead = size * 1.45, tall = rows.reduce((a, r) => a + (r ? lead : lead * 0.55), 0);
  return {lines, rows, lead, fits: tall <= height};
}

function svg(poem, tall) {
  const W = tall ? 1080 : 1200, H = tall ? 1350 : 630, M = tall ? 96 : 80;
  const textWidth = W - M * 2 - (tall ? 0 : 230);
  let size = tall ? 44 : 30, lay = layout(poem, size, textWidth, tall ? 800 : 330);
  while (tall && !lay.fits && size > 22) lay = layout(poem, size -= 2, textWidth, 800);
  const title = Verse.title(lay.lines.flat());
  const titleSize = Math.min(tall ? 66 : 58, Math.floor((W - M * 2 - (tall ? 0 : 160)) / (title.length * EM * 1.05)));
  const top = tall ? 150 : 96;
  const icon = icons[Verse.hash(title) % icons.length];
  const art = icon ? fs.readFileSync(path.join(PUBLIC, icon)).toString('base64') : '';
  const footY = H - (tall ? 80 : 44);
  let y = top + titleSize * 1.55 + (tall ? 30 : 6);
  const body = [], limit = H - (tall ? 190 : 100);
  let cut = false;
  for (const r of lay.rows) {
    if (!r) { y += lay.lead * 0.55; continue; }
    if (y + lay.lead > limit) { cut = true; break; }
    y += lay.lead;
    body.push(`<text x="${M + (r.indent ? size * 1.3 : 0)}" y="${y.toFixed(1)}">${esc(r.seg)}</text>`);
  }
  const kind = Verse.kind(poem.stanzas.map(s => s.map(id => fragments[id])), poem.form);
  const label = (kind ? kind.toUpperCase() + ' · ' : '') + 'FOUND IN TALKIE 1930' + (poem.topic ? ' · ON ' + poem.topic.toUpperCase().slice(0, 40) : '');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#faf6ee" stop-opacity="0"/><stop offset="1" stop-color="#faf6ee"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="#faf6ee"/>
<rect x="${M}" y="${top - 30}" width="44" height="4" rx="2" fill="#ff9200"/>
<text x="${M}" y="${top}" font-family="Source Sans 3" font-weight="600" font-size="${tall ? 22 : 19}" letter-spacing="3" fill="#8b8479">${esc(label)}</text>
<text x="${M}" y="${top + titleSize * 1.25}" font-family="Newsreader" font-weight="500" font-size="${titleSize}" fill="#191a1b">${esc(title)}</text>
<g font-family="Newsreader" font-size="${size}" fill="#2a2a2c">${body.join('')}</g>
${cut ? `<rect x="0" y="${(y - lay.lead * 1.6).toFixed(1)}" width="${W}" height="${(lay.lead * 1.9).toFixed(1)}" fill="url(#fade)"/>` : ''}
${art ? `<image href="data:image/svg+xml;base64,${art}" x="${W - M - (tall ? 150 : 170)}" y="${tall ? H - 300 : H - 270}" width="${tall ? 150 : 170}" height="${tall ? 178 : 202}"/>` : ''}
<text x="${M}" y="${footY}" font-family="Source Sans 3" font-size="${tall ? 24 : 21}" fill="#8b8479">talkieneurons.vercel.app/poems</text>
</svg>`;
}

module.exports = async function handler(req, res) {
  const poem = Verse.decode(String(req.query.c || ''));
  if (!poem || poem.stanzas.flat().length > 24 || poem.stanzas.flat().some(id => !fragments[id])) return res.status(404).send('No such poem');
  poem.topic = String(req.query.on || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  await ready;
  const png = new Resvg(svg(poem, req.query.size === 'tall'), {font: {fontBuffers: fonts, loadSystemFonts: false, defaultFontFamily: 'Newsreader'}}).render().asPng();
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=31536000, immutable');
  res.end(Buffer.from(png));
};
