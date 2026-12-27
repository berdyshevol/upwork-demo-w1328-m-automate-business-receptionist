import { z } from 'zod';
import { SEED_DOCS, type KnowledgeDoc } from './seed';

/** What the visitor changed about the knowledge base. Kept in the visitor's browser (localStorage) and sent with each request. */
export interface VisitorDocs {
  added: { id: string; name: string; content: string }[];
  overrides: Record<string, { removed?: boolean; content?: string }>;
}

export const MAX_DOC_CHARS = 60_000;

export const visitorDocsSchema = z.object({
  added: z
    .array(z.object({ id: z.string().max(80), name: z.string().min(1).max(120), content: z.string().max(MAX_DOC_CHARS) }))
    .max(20)
    .default([]),
  overrides: z.record(z.string().max(80), z.object({ removed: z.boolean().optional(), content: z.string().max(MAX_DOC_CHARS).optional() })).default({}),
});

export const EMPTY_DOCS: VisitorDocs = { added: [], overrides: {} };

export function parseVisitorDocs(raw: unknown): VisitorDocs {
  const r = visitorDocsSchema.safeParse(raw ?? EMPTY_DOCS);
  return r.success ? r.data : EMPTY_DOCS;
}

export function effectiveDocs(v: VisitorDocs): KnowledgeDoc[] {
  const seeded = SEED_DOCS.filter((d) => !v.overrides[d.id]?.removed).map((d) => ({
    ...d,
    content: v.overrides[d.id]?.content ?? d.content,
  }));
  return [...seeded, ...v.added.map((d) => ({ ...d, seeded: false }))];
}
