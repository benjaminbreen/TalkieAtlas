const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
let fragments = [], form = 'free', current = null, lastTopic = '';

const metrical = f => f.y ? f.y >= 8 && f.y <= 13 : f.t.split(' ').length >= 6 && f.t.split(' ').length <= 10;
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const bare = t => t.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const words = t => t.toLowerCase().match(/[a-z]+/g) || [];

// Two blind rounds of human scoring preferred random order to a model's arrangement (research_notes/talkie-poetry/).
// Most persona replies answer "Who are you?"; more than one "I am…" line per poem flattens it.
const firstPerson = t => /^(I|I’m|I'm|I’ve|I've|I’ll|I'll|I’d|I'd|My|Me|Myself)\b/.test(t);
const SHAPES = {free: [[4, 4], [4, 3], [3, 3, 3]], blank: [[5, 5], [4, 6]]};

const length = t => t.split(' ').length;

// Two blind rounds of themed poems (k-means on the embeddings) scored below plain random draws (round six).
function arrange(candidates) {
  const shape = shuffle(SHAPES[form])[0], lines = [];
  for (const f of shuffle(candidates)) {
    if (lines.length >= shape.reduce((a, b) => a + b)) break;
    if (firstPerson(f.t) && lines.some(l => firstPerson(l.t))) continue;
    if (length(f.t) > 16 && lines.some(l => length(l.t) > 16) || length(f.t) > 10 && lines.filter(l => length(l.t) > 10).length >= 3) continue;
    if (!lines.some(l => bare(l.t).includes(bare(f.t)) || bare(f.t).includes(bare(l.t)))) lines.push(f);
  }
  let k = 0;
  return shape.map(n => lines.slice(k, k += n).map(f => f.id)).filter(s => s.length);
}

const BREAK_BEFORE = new Set('and but or nor yet so where when while which who whose that as if though till until because like whether than'.split(' '));
const PREP = new Set('in on at to from with by of over under into through upon across toward towards beneath among between above below behind beyond along'.split(' '));
const WEAK = new Set('a an the of to in on at by for with from and or but my his her its their our your this that these those is are was were be been very not no did do does had has have will would shall should can could may might must one any some every each'.split(' '));

// Break a long fragment into verse lines of about six words, preferring breaks after punctuation, then before a
// conjunction, then before a preposition, and never after an article or a preposition.
function lineate(t) {
  const w = t.split(' '), n = w.length;
  if (n <= 10) return [t];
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
    for (let i = Math.max(0, j - 9); i <= j - 2; i++) {
      const c = best[i] + (j - i - 6) ** 2 * 0.3 + cost(j) + 1;
      if (c < best[j]) { best[j] = c; from[j] = i; }
    }
  }
  const out = [];
  for (let j = n; j > 0; j = from[j]) out.unshift(w.slice(from[j], j).join(' '));
  return out;
}

const pool = () => fragments.filter(f => f.s >= 6 && (form === 'free' || metrical(f)));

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
    ? `<button type="button" class="line" style="--n:${n++}" data-id="${id}" aria-expanded="false">${lineate(fragments[id].t).map((p, i) => `<span class="seg" style="--step:${Math.min(i, 2)}">${esc(p)}</span>`).join('')}</button>` : '').join('')}</div>`).join('')
    + (note ? `<p class="poem-status">${note}</p>` : '');
  $('tools').hidden = false;
  $('tool-status').textContent = '';
  history.replaceState(null, '', '#' + new URLSearchParams({p: stanzas.map(s => s.join(',')).join(';'), f: form}));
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
    render(arrange(near.filter(f => f.s >= 6).concat(near.filter(f => f.s < 6)).slice(0, 40)), '', `On ${topic}`);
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
  if (stanzas.length) render(stanzas);
  else write('');
}).catch(() => { $('poem').innerHTML = '<p class="poem-status">The lines could not be loaded.</p>'; });
