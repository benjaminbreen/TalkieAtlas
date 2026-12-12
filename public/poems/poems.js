const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
let fragments = [], form = 'free', current = null, lastTopic = '', breath = 8;

const metrical = f => f.y ? f.y >= 8 && f.y <= 13 : f.t.split(' ').length >= 6 && f.t.split(' ').length <= 10;
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const bare = t => t.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const words = t => t.toLowerCase().match(/[a-z]+/g) || [];

// Two blind rounds of human scoring preferred random order to a model's arrangement (research_notes/talkie-poetry/).
// Most persona replies answer "Who are you?"; more than one "I am…" line per poem flattens it.
const firstPerson = t => /^(I|I’m|I'm|I’ve|I've|I’ll|I'll|I’d|I'd|My|Me|Myself)\b/.test(t);
const SHAPES = {free: [[4, 4], [4, 3], [3, 3, 3]], blank: [[5, 5], [4, 6]]};

const length = t => t.split(' ').length;
const syllables = w => { w = w.toLowerCase().replace(/[^a-z]/g, ''); return w ? Math.max(1, (w.replace(/e$/, '').match(/[aeiouy]+/g) || []).length) : 0; };
const syl = t => t.split(' ').reduce((a, w) => a + syllables(w), 0);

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

function arrange(candidates, first) {
  const shape = shuffle(SHAPES[form])[0], lines = [], size = shape.reduce((a, b) => a + b);
  breath = form === 'blank' ? 10 : 6 + Math.floor(Math.random() * 5);
  const fits = (f, lines) => {
    if (clunky(f.t) || lines.length && echoes(lines[lines.length - 1].t, f.t)) return false;
    if (syl(f.t) < breath - 3 && lines.filter(l => syl(l.t) < breath - 3).length >= 2) return false;
    if (linking(f.t) && (!lines.length || lines.some(l => linking(l.t)))) return false;
    if (stems(f.t).some(s => s && lines.filter(l => stems(l.t).includes(s)).length >= 2)) return false;
    if (firstPerson(f.t) && lines.some(l => firstPerson(l.t))) return false;
    if (length(f.t) > 16 && lines.some(l => length(l.t) > 16) || length(f.t) > 10 && lines.filter(l => length(l.t) > 10).length >= 3) return false;
    return !lines.some(l => nearCopy(l, f) || bare(l.t).includes(bare(f.t)) || bare(f.t).includes(bare(l.t)));
  };
  const pool = shuffle(candidates);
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

const BREAK_BEFORE = new Set('and but or nor yet so where when while which who whose that as if though till until because like whether than'.split(' '));
const PREP = new Set('in on at to from with by of over under into through upon across toward towards beneath among between above below behind beyond along'.split(' '));
const WEAK = new Set('a an the of to in on at by for with from and or but my his her its their our your this that these those is are was were be been very not no did do does had has have will would shall should can could may might must one any some every each same such own other'.split(' '));

// Break a long fragment into verse lines near the poem's breath, preferring breaks after punctuation, then before a
// conjunction, then before a preposition, and never after an article or a preposition.
function lineate(t) {
  const w = t.split(' '), n = w.length, at = [0];
  for (const x of w) at.push(at[at.length - 1] + syllables(x));
  if (n <= 5 || at[n] <= breath * 1.6) return [t];
  const cost = j => {
    if (j === n) return 0;
    const prev = w[j - 1], next = w[j].toLowerCase().replace(/[^a-z]/g, '');
    let c = /[,;:—–)!?]$/.test(prev) ? 0 : BREAK_BEFORE.has(next) ? 1.5 : PREP.has(next) ? 2.5 : 5;
    if (WEAK.has(prev.toLowerCase().replace(/[^a-z]/g, '')) || /n[’']t$/i.test(prev)) c += 10;
    return c;
  };
  const best = [0], from = [0];
  for (let j = 1; j <= n; j++) {
    best[j] = Infinity;
    for (let i = Math.max(0, j - 10); i <= j - 2; i++) {
      const c = best[i] + (at[j] - at[i] - breath) ** 2 * 0.2 + cost(j) + 1;
      if (c < best[j]) { best[j] = c; from[j] = i; }
    }
  }
  const out = [];
  for (let j = n; j > 0; j = from[j]) out.unshift(w.slice(from[j], j).join(' '));
  return out;
}

// A 5 of eight words or more is expected to read as well as the shortest 6s (human scores, rounds 3, 4 and 8).
const pool = () => fragments.filter(f => (f.s >= 6 || f.s >= 5 && length(f.t) >= 8) && (form === 'free' || metrical(f)));

// Without the API, a topic matches on shared words and tags.
function byWords(topic) {
  const want = new Set(words(topic).filter(w => w.length > 2));
  const hits = f => words(f.t + ' ' + f.g.join(' ')).filter(w => want.has(w)).length;
  return fragments.filter(f => form === 'free' || metrical(f)).map(f => [hits(f) + Math.random() * 0.5, f]).sort((a, b) => b[0] - a[0]).slice(0, 40).map(x => x[1]);
}

function render(stanzas, note = '', label = '') {
  current = stanzas;
  let n = 0;
  $('poem').innerHTML = (label ? `<p class="poem-label">${esc(label)}</p>` : '') + stanzas.map(s => `<div class="stanza">${s.map(id => fragments[id]
    ? `<button type="button" class="line" style="--n:${n++}" data-id="${id}" aria-expanded="false">${lineate(fragments[id].t).map((p, i) => `<span class="seg" style="--step:${Math.min(i, 1)}">${esc(p)}</span>`).join('')}</button>` : '').join('')}</div>`).join('')
    + (note ? `<p class="poem-status">${note}</p>` : '');
  $('tools').hidden = false;
  $('tool-status').textContent = '';
  history.replaceState(null, '', '#' + new URLSearchParams({p: stanzas.map(s => s.join(',')).join(';'), f: form, b: breath}));
}

async function write(topic) {
  lastTopic = topic;
  if (!topic) return render(arrange(pool()));
  $('poem').innerHTML = '<p class="poem-status">Finding lines…</p>';
  $('tools').hidden = true;
  try {
    const res = await fetch('/api/nearest', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({topic})});
    if (!res.ok) throw Error(res.status);
    const near = (await res.json()).ids.map(id => fragments[id]).filter(f => f && (form === 'free' || metrical(f)));
    // The nearest good line opens the poem so it is plainly about the topic; the rest come from the closest 24.
    const first = near.slice(0, 12).find(f => f.s >= 6 && !linking(f.t)) || near[0];
    render(arrange(near.slice(0, 24).filter(f => f !== first), first), '', `On ${topic}`);
  } catch { render(arrange(byWords(topic)), 'Matched on words only: the topic search is unavailable.', `On ${topic}`); }
}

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
$('another').addEventListener('click', () => write(lastTopic));
$('topics').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) { $('topic').value = b.textContent; write(b.textContent); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeSources();
  if ((e.key === 'n' || e.key === 'N') && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest('input, textarea')) write(lastTopic);
});
if (navigator.share) {
  $('share').hidden = false;
  $('share').addEventListener('click', () => navigator.share({title: 'A found poem by Talkie 1930', url: location.href}).catch(() => {}));
}
$('random').addEventListener('click', () => { $('topic').value = ''; write(''); });
document.querySelectorAll('[data-form]').forEach(b => b.addEventListener('click', () => {
  form = b.dataset.form;
  document.querySelectorAll('[data-form]').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b); });
}));
$('copy-link').addEventListener('click', async () => { await navigator.clipboard.writeText(location.href); status('Link copied'); });
$('copy-text').addEventListener('click', async () => {
  const text = current.map(s => s.map(id => lineate(fragments[id].t).map((p, i) => '    '.repeat(Math.min(i, 2)) + p).join('\n')).join('\n')).join('\n\n')
    + '\n\n(Found in Talkie 1930: talkieneurons.vercel.app/poems/)';
  await navigator.clipboard.writeText(text);
  status('Text copied');
});

fetch('fragments.json').then(r => r.json()).then(data => {
  fragments = data;
  const shared = new URLSearchParams(location.hash.slice(1));
  const stanzas = (shared.get('p') || '').split(';').map(s => s.split(',').filter(Boolean).map(Number).filter(id => fragments[id])).filter(s => s.length);
  if (shared.get('f') === 'blank') document.querySelector('[data-form="blank"]').click();
  breath = +shared.get('b') || 8;
  if (stanzas.length) render(stanzas);
  else write('');
}).catch(() => { $('poem').innerHTML = '<p class="poem-status">The lines could not be loaded.</p>'; });
