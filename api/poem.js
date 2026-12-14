// A shared poem link (/poem/<code>/): a page whose preview shows the poem's title, opening lines and card,
// and which sends readers on to the poem on /poems/.
const Verse = require('../public/poems/verse.js');
const fragments = require('../public/poems/fragments.json');

const esc = t => String(t).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

module.exports = function handler(req, res) {
  const code = String(req.query.c || '').replace(/\/$/, '');
  const poem = Verse.decode(code);
  if (!poem || poem.stanzas.flat().length > 14 || poem.stanzas.flat().some(id => !fragments[id])) {
    res.statusCode = 302;
    res.setHeader('Location', '/poems/');
    return res.end();
  }
  const topic = String(req.query.on || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const lines = poem.stanzas.flat().map(id => fragments[id]);
  const title = Verse.title(lines);
  const site = 'https://talkieneurons.vercel.app';
  const on = topic ? `?on=${encodeURIComponent(topic)}` : '';
  const hash = new URLSearchParams({p: poem.stanzas.map(s => s.join(',')).join(';'), f: poem.form, b: poem.breath});
  if (topic) hash.set('on', topic);
  const target = `/poems/#${hash}`;
  const description = lines.slice(0, 3).map(f => f.t).join(' / ').slice(0, 280);
  const card = `${site}/api/poem-card/?c=${code}${topic ? `&on=${encodeURIComponent(topic)}` : ''}`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=31536000');
  res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${{Sonnet: 'a found sonnet', Ballad: 'a found ballad', Couplets: 'found couplets'}[Verse.kind(poem.stanzas.map(s => s.map(id => fragments[id])), poem.form)] || 'a found poem'} by Talkie 1930</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${site}/poem/${code}/${on}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Talkie Persona Library">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${site}/poem/${code}/${on}">
<meta property="og:image" content="${esc(card)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(`“${title}”, a found poem made from sentences written by Talkie 1930`)}">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0; url=${esc(target)}">
<script>location.replace(${JSON.stringify(target)})</script>
</head><body><p><a href="${esc(target)}">${esc(title)}</a>, a found poem by Talkie 1930.</p></body></html>`);
};
