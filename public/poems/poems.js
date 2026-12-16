const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
let fragments = [], live = [], form = 'free', long = false, current = null, lastTopic = '', breath = 8;

const metrical = f => f.y ? f.y >= 8 && f.y <= 13 : f.t.split(' ').length >= 6 && f.t.split(' ').length <= 10;
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const bare = t => t.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const words = t => t.toLowerCase().match(/[a-z]+/g) || [];

// Two blind rounds of human scoring preferred random order to a model's arrangement (research_notes/talkie-poetry/).
// Most persona replies answer "Who are you?"; more than one "I am…" line per poem flattens it.
const firstPerson = t => /^(I|I’m|I'm|I’ve|I've|I’ll|I'll|I’d|I'd|My|Me|Myself)\b/.test(t);
// Both are asked of every line for every poem drawn, so each fragment keeps its answers.
const opener = f => f.op ??= /^(and|but|or|nor|so|then)\b/i.test(f.t);
const self = f => f.me ??= /\b(?:I|[Mm]y|[Mm]e|[Mm]ine|[Mm]yself)\b/.test(f.t);
const SHAPES = {free: [[4, 4], [4, 3], [3, 3, 3]], blank: [[5, 5], [4, 6]]};
const LONG = {free: [[4, 4, 4], [5, 4, 5], [4, 4, 4, 4], [3, 3, 3, 3, 3]], blank: [[5, 5, 5], [6, 6, 4]]};

const length = t => t.split(' ').length;
const {syl} = Verse;

// A word of five letters or more used twice far apart in one long sentence ("optical apparatus … photographic
// apparatus") reads as clunky prose; close repeats ("tumbling, tumbling", "the weight of its weight") stay.
const STOP = new Set('there their which would should could about other these those where every being after before never shall might under while still great things'.split(' '));
const stems = t => words(t).map(w => w.length >= 5 && !STOP.has(w) ? w.replace(/([^s])s$/, '$1') : '');
function clunky(t) {
  const s = stems(t), last = {};
  if (s.length <= 10) return false;
  // A repeated -ing word is usually a refrain ("roaring … roaring").
  return s.some((x, i) => { const far = x && !x.endsWith('ing') && i - (last[x] ?? i) > 3; if (x) last[x] = i; return far; });
}
const echoes = (a, b) => { const s = new Set(stems(a).filter(Boolean)); return stems(b).some(x => s.has(x)); };

// Two blind rounds of themed poems (k-means on the embeddings) scored below plain random draws (round six).
// Each poem gets a breath, a typical line length in syllables: long sentences are broken to it, and at most two
// lines fall well short of it. The breath varies from poem to poem so poems do not all share one pattern.
// Linking words announce an argument that a found poem does not have: one per poem, never the opening line.
const linking = t => /^(?:(?:and|but|or)\s+)?(?:thus|hence|therefore|lastly|finally|accordingly|consequently|moreover|furthermore|besides|secondly|thirdly|firstly|however|nevertheless|nonetheless|in short|in conclusion|for instance|for example)\b/i.test(t);
const ends = t => /[.!?][”"’')]*$/.test(t);
// Two lines sharing a third of their longer words, or two from one reply, read as one thought said twice.
const nearCopy = (a, b) => {
  if (a.l === b.l) return true;
  const x = new Set(stems(a.t).filter(Boolean)), y = new Set(stems(b.t).filter(Boolean));
  const shared = [...x].filter(w => y.has(w)).length;
  return shared && shared / new Set([...x, ...y]).size >= 1 / 3;
};

// A topic poem names its topic in at most two lines (three when long), so most lines are near it only in meaning.
let named = () => false;
function naming(topic) {
  const want = new Set(words(topic).filter(w => w.length > 2 && !['the', 'and', 'for', 'with', 'about', 'from'].includes(w)).map(w => w.replace(/s$/, '')));
  return want.size ? t => words(t).some(w => want.has(w.replace(/s$/, ''))) : () => false;
}

function fits(f, lines) {
  if (named(f.t) && lines.filter(l => named(l.t)).length >= (long ? 3 : 2)) return false;
  if (clunky(f.t) || lines.length && echoes(lines[lines.length - 1].t, f.t)) return false;
  if (form !== 'rhymed' && syl(f.t) < breath - 3 && lines.filter(l => syl(l.t) < breath - 3).length >= 2) return false;
  if (linking(f.t) && (!lines.length || lines.some(l => linking(l.t)))) return false;
  if (stems(f.t).some(s => s && lines.filter(l => stems(l.t).includes(s)).length >= 2)) return false;
  if (firstPerson(f.t) && lines.some(l => firstPerson(l.t))) return false;
  if (length(f.t) > 16 && lines.some(l => length(l.t) > 16) || length(f.t) > 10 && lines.filter(l => length(l.t) > 10).length >= 3) return false;
  return !lines.some(l => nearCopy(l, f) || bare(l.t).includes(bare(f.t)) || bare(f.t).includes(bare(l.t)));
}

function arrange(candidates, first) {
  const shapes = long ? LONG : SHAPES, shape = shuffle(shapes[form] || shapes.free)[0], lines = [], size = shape.reduce((a, b) => a + b);
  breath = form === 'blank' ? 10 : 6 + Math.floor(Math.random() * 5);
  const pool = fresh(weighed(candidates));
  if (first) lines.push(first);
  for (const f of pool) if (lines.length < size && fits(f, lines)) lines.push(f);
  // End on a finished sentence: move one there, or swap in an unused one.
  const last = lines.length - 1;
  if (last > 0 && !ends(lines[last].t)) {
    const i = lines.findIndex((l, i) => i > 0 && i < last && ends(l.t) && !echoes(lines[last].t, l.t));
    if (i >= 0) lines.push(lines.splice(i, 1)[0]);
    else {
      const f = pool.find(f => !lines.includes(f) && ends(f.t) && fits(f, lines.slice(0, -1)));
      if (f) lines[last] = f;
    }
  }
  let k = 0;
  return shape.map(n => lines.slice(k, k += n).map(f => f.id)).filter(s => s.length);
}

// Rhyme schemes, a letter a line (x need not rhyme), with the syllables a line may have.
const SCHEMES = [['ABAB CDCD EFEF GG', 8, 13], ['ABAB CDCD EFEF GG', 8, 13], ['xAxA xBxB xCxC', 5, 11], ['AA BB CC DD', 6, 12]];
const LONG_SCHEMES = [['ABAB CDCD EFEF GG', 8, 13], ['xAxA xBxB xCxC xDxD xExE', 5, 11], ['xAxA xBxB xCxC xDxD xExE', 5, 11], ['AA BB CC DD EE FF GG', 6, 12]];
// Last words rhyme from their last stressed vowel on (r, from the CMU dictionary), with different consonants before it:
// night and light, not light and daylight.
// A fourth item in r marks a weak rhyme, on a vowel without primary stress (tempo, highway); those are used only when
// strong ones run out. Ballads also take near rhymes, with consonants of a kind: stone and home, seat and sleep.
const weak = e => e.r.length > 3;
const KIN = {M: 'N', NG: 'N', P: 'T', B: 'T', D: 'T', K: 'T', G: 'T', V: 'S', F: 'S', TH: 'S', DH: 'S', Z: 'S', SH: 'S', ZH: 'S', CH: 'S', JH: 'S'};
const loose = key => key.split(' ').map(p => KIN[p] || p).join(' ');

// Lines already shown this visit go to the back of every queue, so a reader meets them again only when fresh ones run out.
const seen = new Set((() => { try { return JSON.parse(sessionStorage.getItem('poems-seen')) || []; } catch { return []; } })());
function remember(ids) {
  for (const id of ids) { seen.delete(id); seen.add(id); }
  try { sessionStorage.setItem('poems-seen', JSON.stringify([...seen].slice(-1500))); } catch {}
}
// A 5 of eight words or more is expected to read as well as the shortest 6s (human scores, rounds 3, 4 and 8); short 5s
// and the 4s read worse, so they are drawn less often (a weighted shuffle), not never. So are lines opening on "And" and
// lines about "I", which crowd the lines near some topics.
const weight = f => f.w ??= f.s >= 7 ? 1 : f.s >= 6 ? 0.8 : f.s >= 5 ? (length(f.t) >= 8 ? 0.6 : 0.35) : 0.25;
const weighed = a => a.map(f => [Math.random() ** (1 / (weight(f) * (opener(f) ? 0.4 : 1) * (self(f) ? 0.7 : 1))), f]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
const fresh = a => [...a.filter(f => !seen.has(f.id)), ...a.filter(f => seen.has(f.id))];

// A fragment fills one line, or two lines of one stanza when it is long and breaks at a comma (Verse.halves): then it
// rhymes at the comma and at its end, and may even rhyme with itself. Lines nearest the topic are tried first, so a
// rhyme partner comes from further off only when the near ones have none.
function rhymed(near, rest = []) {
  breath = 13;
  for (const [scheme, lo, hi] of shuffle(long ? LONG_SCHEMES : SCHEMES)) {
    const units = [], key = scheme[0] === 'x' ? e => loose(e.r[0]) : e => e.r[0];
    for (const [tier, list] of [near.slice(0, 40), near.slice(40), rest].entries()) for (const f of list) {
      if (!f.r || linking(f.t)) continue;
      const h = Verse.halves(f, 'rhymed'), u = {f, tier};
      if (h) { if (h.parts.every(p => syl(p) >= lo && syl(p) <= hi)) u.ends = [{r: h.rhyme, u}, {r: f.r, u, end: true}]; }
      else if ((f.y || syl(f.t)) >= lo && (f.y || syl(f.t)) <= hi) u.ends = [{r: f.r, u, end: true}];
      if (u.ends) units.push(u);
    }
    // Each attempt draws a new order: nearest the topic first, then unseen this visit, then, in sonnets, lines that scan
    // as iambs (f.i, the share of syllables that fit), and away from lines opening on "And" or about "I", with enough
    // chance mixed in that the lean is not a rule.
    const sonnet = scheme.length > 16, groups = new Map();
    const reorder = () => {
      for (const u of units) u.k = u.tier * 100 + (seen.has(u.f.id) ? 10 : 0) + Math.random() * 1.5 + (1 - weight(u.f)) * 2 - (sonnet ? (u.f.i ?? 0.6) * 2 : 0) + (opener(u.f) ? 1.5 : 0) + (self(u.f) ? 1 : 0);
      units.sort((a, b) => a.k - b.k);
      groups.clear();
      for (const e of units.flatMap(u => u.ends)) groups.set(key(e), [...groups.get(key(e)) || [], e]);
    };
    reorder();
    let strong = true;
    const answers = (a, b) => a !== b && key(a) === key(b) && a.r[1] !== b.r[1] && a.r[2] !== b.r[2]
      && !(strong && (weak(a) || weak(b))) && (a.u === b.u || !nearCopy(a.u.f, b.u.f));
    const stanza = scheme.split(' ').flatMap((s, k) => [...s].map(() => k));
    const slots = scheme.replace(/ /g, ''), n = slots.length, closing = slots[n - 1], cache = [new Map(), new Map()];
    // A line opens a rhyme only if some line can answer it; the pair that ends the poem needs an answer that ends a sentence.
    const answerable = (e, last) => groups.get(key(e)).some(g => answers(e, g) && (!last || g.end && ends(g.u.f.t)));
    for (let attempt = 0; attempt < 30; attempt++) {
      strong = attempt < 20;
      if (attempt) reorder();
      const paired = cache[+strong];
      const lines = [], by = {}, used = new Set(), out = scheme.split(' ').map(() => []);
      const takes = (e, j) => {
        const c = slots[j];
        return by[c] ? answers(e, by[c]) : !used.has(key(e)) && (c === 'x'
          || (c === closing ? answerable(e, true) : paired.get(e) ?? paired.set(e, answerable(e)).get(e)));
      };
      const can = (u, i) => {
        if (lines.includes(u.f) || u.ends.length === 2 && (i + 1 >= n || stanza[i + 1] !== stanza[i])) return false;
        if (!takes(u.ends[0], i)) return false;
        // The second half is checked against the first, as if the first were placed.
        if (u.ends.length === 2) {
          const c = slots[i], had = by[c];
          if (c !== 'x' && !had) by[c] = u.ends[0];
          used.add(key(u.ends[0]));
          const ok = takes(u.ends[1], i + 1);
          used.delete(key(u.ends[0]));
          if (c !== 'x' && !had) delete by[c];
          if (!ok) return false;
        }
        return fits(u.f, lines);
      };
      for (let i = 0; i < n;) {
        const partner = by[slots[i]];
        // Exact rhymes come before near ones.
        const from = partner ? groups.get(key(partner)).filter(e => e === e.u.ends[0]).sort((a, b) => (a.r[0] !== partner.r[0]) - (b.r[0] !== partner.r[0])).map(e => e.u) : units;
        const u = i === n - 1 && from.find(u => ends(u.f.t) && can(u, i)) || !i && from.find(u => !opener(u.f) && can(u, i)) || from.find(u => can(u, i));
        if (!u) break;
        lines.push(u.f);
        out[stanza[i]].push(u.f.id);
        for (const e of u.ends) { used.add(key(e)); if (slots[i] !== 'x') by[slots[i]] ??= e; i++; }
      }
      if (out.flat().length === lines.length && lines.reduce((k, f) => k + (Verse.halves(f, 'rhymed') ? 2 : 1), 0) === n) return out;
    }
  }
  return arrange(near.length ? near : rest);
}

const pool = () => live.filter(f => form !== 'blank' || metrical(f));

// Several poems are drawn and the one with the fewest faults is shown: an opening on "And", lines opening on the same
// word, too many lines about "I" and "my", lines already shown this visit, and a rhymed poem that missed its form.
function faults(stanzas) {
  const ls = stanzas.flat().map(id => fragments[id]), first = ls.map(f => words(f.t)[0]), count = {};
  let c = opener(ls[0]) ? 4 : 0;
  for (const w of first) count[w] = (count[w] || 0) + 1;
  for (const [w, k] of Object.entries(count)) c += Math.max(0, k - (w === 'the' ? 2 : 1)) * 1.5;
  c += Math.max(0, ls.filter(self).length - Math.ceil(ls.length / 6)) * 2;
  c += ls.filter(f => seen.has(f.id)).length;
  if (form === 'rhymed' && !Verse.kind(stanzas.map(s => s.map(id => fragments[id])), form)) c += 20;
  return c;
}
function best(make, n = form === 'rhymed' ? 4 : 12) {
  let top = null;
  for (let k = 0; k < n && !(top && top.cost === 0); k++) {
    const stanzas = make(), cost = faults(stanzas);
    if (!top || cost < top.cost) top = {stanzas, cost, breath};
  }
  breath = top.breath;
  return top.stanzas;
}

// near: lines nearest the topic in meaning, nearest first. The nearest good one opens the poem so it is plainly about
// the topic; the rest come from the 24 nearest (40 when long) that do not name it, with those that do mixed in.
function compose(topic, near) {
  named = naming(topic);
  if (!topic) return best(() => form === 'rhymed' ? rhymed([], live) : arrange(pool()));
  if (form === 'rhymed') { const rest = live.filter(f => !near.includes(f)); return best(() => rhymed(near, rest)); }
  const first = near.slice(0, 12).find(f => f.s >= 6 && !linking(f.t) && !/^(and|but|or)\b/i.test(f.t)) || near[0];
  const others = near.filter(f => f !== first), quiet = others.filter(f => !named(f.t)).slice(0, long ? 40 : 24);
  const loud = others.slice(0, others.indexOf(quiet.at(-1)) + 1).filter(f => named(f.t));
  return best(() => arrange([...quiet, ...loud], first));
}

// Without the API, a topic matches on shared words and tags.
function byWords(topic) {
  const want = new Set(words(topic).filter(w => w.length > 2));
  const hits = f => words(f.t + ' ' + f.g.join(' ')).filter(w => want.has(w)).length;
  return live.filter(f => form !== 'blank' || metrical(f)).map(f => [hits(f) + Math.random() * 0.5, f]).sort((a, b) => b[0] - a[0]).slice(0, 40).map(x => x[1]);
}

// The widest verse line that fits the poem's box, so a phone never wraps a line a second time.
function fit() {
  const box = $('poem'), cs = getComputedStyle(box), line = box.querySelector('.line') || box;
  const ctx = fit.ctx || (fit.ctx = document.createElement('canvas').getContext('2d'));
  const size = parseFloat(getComputedStyle(line).fontSize) || 17;
  ctx.font = `${size}px "Libre Caslon Text", Georgia, serif`;
  const per = ctx.measureText('a little while ago the sea was blowing at the window').width / 52;
  return Math.max(20, Math.floor((box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - size * 1.4) / per));
}
const code = () => Verse.encode(current.stanzas, form, breath);
const shareUrl = () => `${location.origin}/poem/${code()}/` + (current.topic ? `?on=${encodeURIComponent(current.topic)}` : '');
const poemTitle = () => Verse.title(current.stanzas.flat().map(id => fragments[id]));

function render(stanzas, note = '', topic = '') {
  current = {stanzas, topic, note};
  remember(stanzas.flat());
  draw();
  $('tools').hidden = false;
  $('tool-status').textContent = '';
  const hash = {p: stanzas.map(s => s.join(',')).join(';'), f: form, b: breath};
  if (topic) hash.on = topic;
  history.replaceState(null, '', '#' + new URLSearchParams(hash));
  document.title = `${poemTitle()} · Found poems · Talkie Persona Library`;
}

function draw(still = false) {
  const {stanzas, topic, note} = current, width = fit();
  $('poem').classList.toggle('still', still);
  draw.width = width;
  let n = 0;
  // The phrase the title was lifted from is marked where it stands in the poem.
  const from = Verse.source(stanzas.flat().map(id => fragments[id]));
  const seg = (id, p) => {
    const at = from && from.id === +id ? p.indexOf(from.phrase) : -1;
    return at < 0 ? esc(p) : esc(p.slice(0, at)) + `<mark class="title-from">${esc(from.phrase)}</mark>` + esc(p.slice(at + from.phrase.length));
  };
  const kind = Verse.kind(stanzas.map(s => s.map(id => fragments[id])), form), label = kind ? kind + (topic ? ' on ' + topic : '') : topic && 'On ' + topic;
  $('poem').innerHTML = `<div class="poem-head">${label ? `<p class="poem-label">${esc(label)}</p>` : ''}<h2>${esc(poemTitle())}</h2></div>`
    + stanzas.map(s => `<div class="stanza">${s.map(id => fragments[id]
    ? `<button type="button" class="line" style="--n:${n++}" data-id="${id}" aria-expanded="false">${Verse.rows(fragments[id], form, breath, width).map(r => `<span class="seg" style="--step:${+r.indent}">${seg(id, r.seg)}</span>`).join('')}</button>` : '').join('')}</div>`).join('')
    + (note ? `<p class="poem-status">${note}</p>` : '');
}
addEventListener('resize', () => { clearTimeout(draw.t); draw.t = setTimeout(() => { if (current && fit() !== draw.width) draw(true); }, 150); });

async function write(topic) {
  lastTopic = topic;
  if (!topic) return render(compose('', []));
  $('poem').innerHTML = '<p class="poem-status">Finding lines…</p>';
  $('tools').hidden = true;
  try {
    const res = await fetch('/api/nearest/', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({topic})});
    if (!res.ok) throw Error(res.status);
    const near = (await res.json()).ids.map(id => fragments[id]).filter(f => f && !f.x && (form !== 'blank' || metrical(f)));
    render(compose(topic, near), '', topic);
  } catch { render(compose(topic, byWords(topic)), 'Matched on words only: the topic search is unavailable.', topic); }
}

// On a phone the poem may be scrolled away when a new one arrives.
const reveal = () => { const top = $('poem').getBoundingClientRect().top; if (top < 0 || top > innerHeight * 0.6) $('poem').scrollIntoView({behavior: 'smooth', block: 'start'}); };
const another = async () => { await write(lastTopic); reveal(); };

$('poem').addEventListener('click', e => {
  const line = e.target.closest('.line');
  if (!line) return;
  const open = line.nextElementSibling?.classList.contains('source');
  closeSources();
  if (open) return;
  const f = fragments[line.dataset.id];
  line.setAttribute('aria-expanded', 'true');
  line.insertAdjacentHTML('afterend', `<span class="source">From ${esc(f.c)} · <a href="${esc(f.l)}" target="_blank" rel="noopener">Read the whole reply</a></span>`);
});

const closeSources = () => {
  $('poem').querySelectorAll('.source').forEach(s => s.remove());
  $('poem').querySelectorAll('.line').forEach(l => l.setAttribute('aria-expanded', 'false'));
};
const status = text => { $('tool-status').textContent = text; clearTimeout(status.t); status.t = setTimeout(() => { $('tool-status').textContent = ''; }, 2000); };

$('poem-form').addEventListener('submit', e => { e.preventDefault(); write($('topic').value.trim()); });
$('another').addEventListener('click', another);
$('topics').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (b) { $('topic').value = b.textContent; await write(b.textContent); reveal(); }
});
// Swipe the poem sideways for another.
let touch = null;
$('poem').addEventListener('touchstart', e => { touch = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, {passive: true});
$('poem').addEventListener('touchend', e => {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX - touch[0], dy = e.changedTouches[0].clientY - touch[1];
  touch = null;
  if (Math.abs(dx) > 70 && Math.abs(dy) < 50) { $('poem').classList.add(dx < 0 ? 'out-left' : 'out-right'); setTimeout(() => { $('poem').classList.remove('out-left', 'out-right'); another(); }, 160); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeSources();
  if ((e.key === 'n' || e.key === 'N') && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest('input, textarea')) write(lastTopic);
});
$('share').addEventListener('click', async () => {
  const title = poemTitle(), url = shareUrl();
  if (navigator.share) return navigator.share({title, text: `“${title}”, a found poem by Talkie 1930`, url}).catch(() => {});
  await navigator.clipboard.writeText(url);
  status('Link copied');
});
$('save-image').addEventListener('click', async () => {
  status('Making the card…');
  try {
    const res = await fetch(`/api/poem-card/?c=${code()}&size=tall` + (current.topic ? `&on=${encodeURIComponent(current.topic)}` : ''));
    if (!res.ok) throw Error(res.status);
    const name = poemTitle().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png';
    const file = new File([await res.blob()], name, {type: 'image/png'});
    if (navigator.canShare && navigator.canShare({files: [file]}) && matchMedia('(pointer: coarse)').matches) {
      status('');
      return navigator.share({files: [file], title: poemTitle()}).catch(() => {});
    }
    const a = Object.assign(document.createElement('a'), {href: URL.createObjectURL(file), download: name});
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status('Image saved');
  } catch { status('The card could not be made'); }
});
$('random').addEventListener('click', () => { $('topic').value = ''; write(''); });
try { long = localStorage.getItem('poems-long') === '1'; } catch {}
$('long').checked = long;
$('long').addEventListener('change', () => { long = $('long').checked; try { localStorage.setItem('poems-long', long ? '1' : ''); } catch {} another(); });
function setForm(name) {
  const b = document.querySelector(`[data-form="${name}"]`);
  if (!b) return;
  form = name;
  document.querySelectorAll('[data-form]').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b); });
}
document.querySelectorAll('[data-form]').forEach(b => b.addEventListener('click', () => { setForm(b.dataset.form); another(); }));
$('copy-link').addEventListener('click', async () => { await navigator.clipboard.writeText(shareUrl()); status('Link copied'); });
$('copy-text').addEventListener('click', async () => {
  const text = poemTitle() + '\n\n' + current.stanzas.map(s => s.map(id => Verse.rows(fragments[id], form, breath).map(r => (r.indent ? '    ' : '') + r.seg).join('\n')).join('\n')).join('\n\n')
    + `\n\n(Found in Talkie 1930: ${shareUrl()})`;
  await navigator.clipboard.writeText(text);
  status('Text copied');
});

fetch('fragments.json').then(r => r.json()).then(data => {
  fragments = data;
  live = data.filter(f => !f.x);
  const shared = new URLSearchParams(location.hash.slice(1));
  const stanzas = (shared.get('p') || '').split(';').map(s => s.split(',').filter(Boolean).map(Number).filter(id => fragments[id])).filter(s => s.length);
  setForm(shared.get('f'));
  breath = +shared.get('b') || 8;
  lastTopic = shared.get('on') || '';
  if (stanzas.length) render(stanzas, '', lastTopic);
  else write('');
  document.fonts.ready.then(() => { if (current && fit() !== draw.width) draw(true); });
}).catch(() => { $('poem').innerHTML = '<p class="poem-status">The lines could not be loaded.</p>'; });
