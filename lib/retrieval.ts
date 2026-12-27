// Lexical keyword retrieval (BM25 over paragraph chunks). No embeddings, no vector DB.
import type { KnowledgeDoc } from './seed';

export const RETRIEVAL_KIND = 'Lexical keyword search (BM25 over paragraph chunks) — no embeddings';

const STOP = new Set(
  'a an and are as at be been but by can could did do does doing for from had has have how i if in into is it its just me my of on or our ours please so than that the their them then there these they this to too us was we were what whats when where which who why will with would you your yours yourself about any anything tell know like want need get got im also much many some there s t'.split(
    ' ',
  ),
);

export function stem(w: string): string {
  let s = w;
  if (s.length > 5 && s.endsWith('ies')) s = s.slice(0, -3) + 'y';
  else if (s.length > 4 && s.endsWith('es') && !s.endsWith('ses')) s = s.slice(0, -1);
  if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
  if (s.length > 5 && s.endsWith('ing')) s = s.slice(0, -3);
  else if (s.length > 4 && s.endsWith('ed')) s = s.slice(0, -2);
  if (s.length > 4 && s.endsWith('e')) s = s.slice(0, -1);
  return s;
}

export function tokenize(text: string): string[] {
  return (text.toLowerCase().replace(/[’']/g, '').match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w) && w.length > 1).map(stem);
}

const EXPAND: Record<string, string[]> = {
  window: ['within', 'period'],
  cost: ['pric', 'charg'],
  pay: ['payment'],
  wheelchair: ['accessibility', 'step'],
  car: ['park'],
  kid: ['children', 'child'],
};

export interface Chunk {
  docId: string;
  docName: string;
  text: string;
}

export function chunkDoc(doc: KnowledgeDoc): Chunk[] {
  const paras = doc.content
    .replace(/\r/g, '')
    .split(/\n\s*\n|\n(?=[A-Z][^\n]{0,40}:)/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 0);
  const out: Chunk[] = [];
  for (const p of paras) {
    if (p.length <= 600) {
      out.push({ docId: doc.id, docName: doc.name, text: p });
      continue;
    }
    const sentences = p.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [p];
    let buf = '';
    for (const s of sentences) {
      if ((buf + s).length > 500 && buf) {
        out.push({ docId: doc.id, docName: doc.name, text: buf.trim() });
        buf = '';
      }
      buf += s;
    }
    if (buf.trim()) out.push({ docId: doc.id, docName: doc.name, text: buf.trim() });
  }
  return out;
}

export interface Hit {
  docId: string;
  docName: string;
  passage: string;
  score: number;
  coverage: number;
}

/** Returns passages that genuinely match the question; empty when nothing relevant exists (never a "closest guess"). */
export function search(docs: KnowledgeDoc[], query: string, limit = 2): Hit[] {
  const chunks = docs.flatMap(chunkDoc);
  const toks = chunks.map((c) => tokenize(`${c.docName} ${c.text}`));
  const vocab = new Set(toks.flat());
  // caller phrasing → document phrasing, only when the caller's word is absent from every document
  const q = Array.from(new Set(tokenize(query).map((w) => (vocab.has(w) ? w : (EXPAND[w] ?? []).find((x) => vocab.has(x)) ?? w))));
  if (!chunks.length || !q.length) return [];
  const N = chunks.length;
  const avg = toks.reduce((a, t) => a + t.length, 0) / N;
  const df = new Map<string, number>();
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) ?? 0) + 1);
  // a term absent from every chunk is as informative as the rarest term
  const idf = (w: string) => Math.log(1 + (N - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5));
  // words no document contains still count against coverage, at half weight
  const totalIdf = q.reduce((a, w) => a + (df.has(w) ? idf(w) : idf(w) * 0.5), 0);
  const k1 = 1.2;
  const b = 0.75;

  const hits: Hit[] = [];
  chunks.forEach((c, i) => {
    const tf = new Map<string, number>();
    for (const w of toks[i]) tf.set(w, (tf.get(w) ?? 0) + 1);
    let score = 0;
    let covered = 0;
    for (const w of q) {
      const f = tf.get(w) ?? 0;
      if (!f) continue;
      covered += idf(w);
      score += idf(w) * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * toks[i].length) / avg)));
    }
    const coverage = totalIdf ? covered / totalIdf : 0;
    if (score > 0) hits.push({ docId: c.docId, docName: c.docName, passage: c.text, score, coverage });
  });
  hits.sort((a, b) => b.score - a.score);
  const best = hits[0];
  if (!best || best.coverage < 0.45) return [];
  return hits.filter((h) => h.coverage >= 0.45 && h.score >= best.score * 0.6).slice(0, limit);
}

/** The single most relevant sentence(s) of a passage, for a spoken answer. */
export function bestSentence(passage: string, query: string): string {
  const q = new Set(tokenize(query));
  const body = passage.replace(/^[A-Z][^:]{0,40}:\s*/, '');
  const sentences = body.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((s) => s.trim()) ?? [body];
  let best = sentences[0];
  let bestScore = -1;
  for (const s of sentences) {
    const sc = tokenize(s).filter((w) => q.has(w)).length;
    if (sc > bestScore) {
      best = s;
      bestScore = sc;
    }
  }
  return best;
}
