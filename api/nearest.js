// Returns the ids of the Talkie fragments nearest in meaning to a topic (vectors from build_poems.py).
const data = require('./nearest-data.json');
const vectors = new Int8Array(Buffer.from(data.vectors, 'base64'));
const count = vectors.length / data.dims;

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({error: 'Method not allowed'}); }
  const origin = req.headers.origin;
  try { if (origin && new URL(origin).host !== req.headers.host) return res.status(403).json({error: 'Origin not allowed'}); }
  catch { return res.status(403).json({error: 'Origin not allowed'}); }
  if (Number(req.headers['content-length']) > 1024) return res.status(413).json({error: 'Request too large'});
  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}; }
  catch { return res.status(400).json({error: 'Invalid request'}); }
  const topic = String(body.topic || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!topic) return res.status(400).json({error: 'Topic required'});
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({error: 'Topics unavailable'});
  try {
    const r = await fetch('https://api.openai.com/v1/embeddings', {method: 'POST', headers: {Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({model: data.model, input: topic, dimensions: data.dims}), signal: AbortSignal.timeout(15000)});
    if (!r.ok) throw Error(`OpenAI ${r.status}`);
    const q = (await r.json()).data[0].embedding;
    const scored = [];
    for (let id = 0; id < count; id++) {
      let s = 0;
      for (let d = 0; d < data.dims; d++) s += q[d] * vectors[id * data.dims + d];
      scored.push([s, id]);
    }
    return res.status(200).json({ids: scored.sort((a, b) => b[0] - a[0]).slice(0, 120).map(x => x[1])});
  } catch { return res.status(503).json({error: 'Topics unavailable. Please try again.'}); }
};
