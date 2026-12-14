// Line breaks, titles and share codes for found poems. Loaded by poems.js in the page and by api/poem*.js on the
// server, so a shared link, its preview card and the page always agree.
(function (root) {
  const syllables = w => { w = w.toLowerCase().replace(/[^a-z]/g, ''); return w ? Math.max(1, (w.replace(/e$/, '').match(/[aeiouy]+/g) || []).length) : 0; };
  const syl = t => t.split(' ').reduce((a, w) => a + syllables(w), 0);

  const BREAK_BEFORE = new Set('and but or nor yet so where when while which who whose that as if though till until because like whether than'.split(' '));
  const PREP = new Set('in on at to from with by of over under into through upon across toward towards beneath among between above below behind beyond along'.split(' '));
  const WEAK = new Set('a an the of to in on at by for with from and or but my his her its their our your this that these those is are was were be been very not no did do does had has have will would shall should can could may might must one any some every each same such own other'.split(' '));

  // Break a long fragment into verse lines near the poem's breath (syllables per line), preferring breaks after
  // punctuation, then before a conjunction, then before a preposition, and never after an article or a preposition.
  // maxChars keeps each piece inside a narrow screen or a card, so the browser never wraps a line a second time.
  function lineate(t, breath, maxChars = Infinity) {
    const w = t.split(' '), n = w.length, at = [0], ch = [0];
    for (const x of w) { at.push(at[at.length - 1] + syllables(x)); ch.push(ch[ch.length - 1] + x.length + 1); }
    if (n <= 5 && ch[n] - 1 <= maxChars || at[n] <= breath * 1.6 && ch[n] - 1 <= maxChars) return [t];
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
      for (let i = Math.max(0, j - 10); i <= j - 1; i++) {
        const wide = ch[j] - ch[i] - 1 > maxChars;
        if (j - i < 2 && !wide) continue;
        const c = best[i] + (at[j] - at[i] - breath) ** 2 * 0.2 + cost(j) + 1 + (wide ? 60 : 0);
        if (c < best[j]) { best[j] = c; from[j] = i; }
      }
    }
    const out = [];
    for (let j = n; j > 0; j = from[j]) out.unshift(w.slice(from[j], j).join(' '));
    return out;
  }

  const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const SMALL = new Set('a an the of and or in on at to by for with from as but nor into onto upon'.split(' '));
  const titleCase = p => p.split(' ').map((w, i, a) => i && i < a.length - 1 && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1)).join(' ');

  // A found poem takes its title from a phrase inside it, never from the opening line it would only repeat. The
  // phrases (fragments' h) were picked and scored by a model; among the best few the choice is fixed by the lines.
  function source(lines) {
    const all = lines.flatMap((f, i) => (f.h || []).map(([p, s]) => ({id: f.id, phrase: p, s: s + (i ? 0 : -3)})));
    if (!all.length) return null;
    const top = Math.max(...all.map(x => x.s)), near = all.filter(x => x.s >= top - 1);
    return near[hash(lines.map(f => f.id).join('.')) % near.length];
  }
  const title = lines => { const s = source(lines); return s ? titleCase(s.phrase) : 'Untitled'; };

  // Rhymed poems are named by their stanzas: 4, 4, 4, 2 lines is a sonnet.
  const kind = (stanzas, form) => form !== 'rhymed' ? '' : stanzas.map(s => s.length).join() === '4,4,4,2' ? 'Sonnet'
    : stanzas.every(s => s.length === 2) ? 'Couplets' : 'Ballad';

  // Share codes: base-36 ids, '.' between lines and '-' between stanzas, then '~', the form and the breath.
  const encode = (stanzas, form, breath) => stanzas.map(s => s.map(id => id.toString(36)).join('.')).join('-') + '~' + form[0] + breath.toString(36);
  function decode(code) {
    const m = /^([0-9a-z.\-]+)~([fbr])([0-9a-z])$/.exec(code || '');
    if (!m) return null;
    const stanzas = m[1].split('-').map(s => s.split('.').filter(Boolean).map(x => parseInt(x, 36))).filter(s => s.length && s.every(Number.isFinite));
    return stanzas.length ? {stanzas, form: {f: 'free', b: 'blank', r: 'rhymed'}[m[2]], breath: parseInt(m[3], 36)} : null;
  }

  const api = {syllables, syl, lineate, title, source, kind, encode, decode, hash};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Verse = api;
})(this);
