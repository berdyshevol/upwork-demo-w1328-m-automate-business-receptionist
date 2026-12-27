'use client';
import { useEffect, useRef, useState } from 'react';
import { SEED_DOCS } from '@/lib/seed';
import { EMPTY_DOCS, MAX_DOC_CHARS, effectiveDocs, type VisitorDocs } from '@/lib/docs';
import { loadDocs, saveDocs } from '@/lib/docs-client';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Textarea } from './ui';

async function fileToText(file: File): Promise<string> {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/extract', { method: 'POST', body: fd });
    const j = (await res.json()) as { text?: string; error?: string };
    if (!res.ok || !j.text) throw new Error(j.error ?? 'Could not read that PDF');
    return j.text;
  }
  return file.text();
}

export function DocumentsPanel({ compact = false }: { compact?: boolean }) {
  const [docs, setDocs] = useState<VisitorDocs>(EMPTY_DOCS);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [replacing, setReplacing] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDocs(loadDocs());
    const on = () => setDocs(loadDocs());
    window.addEventListener('rx-docs', on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener('rx-docs', on);
      window.removeEventListener('storage', on);
    };
  }, []);

  const update = (v: VisitorDocs) => {
    setDocs(v);
    saveDocs(v);
  };

  const upsert = (docName: string, content: string, id?: string) => {
    const clean = content.slice(0, MAX_DOC_CHARS);
    const seed = SEED_DOCS.find((d) => d.id === id);
    if (seed) {
      update({ ...docs, overrides: { ...docs.overrides, [seed.id]: { content: clean } } });
      return;
    }
    const existing = docs.added.find((d) => d.id === id || d.name.toLowerCase() === docName.toLowerCase());
    if (existing) update({ ...docs, added: docs.added.map((d) => (d.id === existing.id ? { ...d, name: docName, content: clean } : d)) });
    else update({ ...docs, added: [...docs.added, { id: `doc-${Date.now().toString(36)}`, name: docName, content: clean }].slice(-20) });
  };

  const remove = (id: string) => {
    if (SEED_DOCS.some((d) => d.id === id)) update({ ...docs, overrides: { ...docs.overrides, [id]: { removed: true } } });
    else update({ ...docs, added: docs.added.filter((d) => d.id !== id) });
    if (replacing === id) cancelEdit();
  };

  const cancelEdit = () => {
    setReplacing(null);
    setName('');
    setText('');
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setStatus(`Reading ${f.name}…`);
    try {
      const content = await fileToText(f);
      if (!content.trim()) throw new Error('That file is empty');
      if (replacing) {
        const target = all.find((d) => d.id === replacing);
        upsert(target?.name ?? f.name, content, replacing);
        cancelEdit();
      } else upsert(f.name, content);
      setStatus(`Added ${f.name} (${content.length.toLocaleString()} characters${content.length > MAX_DOC_CHARS ? ', truncated' : ''}).`);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const all = effectiveDocs(docs);
  const removedSeeds = SEED_DOCS.filter((d) => docs.overrides[d.id]?.removed);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Knowledge documents</CardTitle>
        <p className="text-xs text-muted-foreground">
          The receptionist answers only from these. Upload PDF, TXT or MD, or paste text. Your documents stay in this browser and are sent with each question.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul data-testid="doc-list" className="divide-y divide-border rounded-md border border-border">
          {all.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate font-medium">{d.name}</div>
                <div className="text-xs text-muted-foreground">
                  {d.content.length.toLocaleString()} chars · {d.seeded ? (docs.overrides[d.id]?.content ? 'seeded, edited by you' : 'seeded') : 'added by you'}
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Replace ${d.name}`}
                  onClick={() => {
                    setReplacing(d.id);
                    setName(d.name);
                    setText(d.content);
                  }}
                >
                  Replace
                </Button>
                <Button size="sm" variant="ghost" className="text-rose-700" aria-label={`Remove ${d.name}`} onClick={() => remove(d.id)}>
                  Remove
                </Button>
              </div>
            </li>
          ))}
          {!all.length && <li className="px-3 py-2 text-sm text-muted-foreground">No documents — every question will get “I don’t know”.</li>}
        </ul>
        {removedSeeds.length > 0 && (
          <button className="text-xs text-primary underline" onClick={() => update({ ...docs, overrides: {} })}>
            Restore {removedSeeds.length} removed seeded document{removedSeeds.length > 1 ? 's' : ''}
          </button>
        )}

        <div className="space-y-2 rounded-md bg-muted/60 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">{replacing ? `Replacing “${all.find((d) => d.id === replacing)?.name}”` : 'Add a document'}</span>
            {replacing && <Badge tone="amber">editing</Badge>}
          </div>
          <div>
            <Label htmlFor="doc-upload">Upload PDF / TXT / MD</Label>
            <input
              id="doc-upload"
              ref={fileRef}
              aria-label="Upload document"
              type="file"
              accept=".pdf,.txt,.md,text/plain,text/markdown,application/pdf"
              className="mt-1 block w-full text-xs file:mr-2 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-white"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </div>
          <div>
            <Label htmlFor="doc-name">Document name</Label>
            <Input id="doc-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Refund policy" />
          </div>
          <div>
            <Label htmlFor="doc-text">Document text</Label>
            <Textarea id="doc-text" rows={compact ? 3 : 5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste policy text here…" />
          </div>
          <div className="flex gap-2">
            {replacing ? (
              <>
                <Button
                  size="sm"
                  disabled={!text.trim()}
                  onClick={() => {
                    upsert(name.trim() || 'Untitled', text, replacing);
                    setStatus('Replacement saved.');
                    cancelEdit();
                  }}
                >
                  Save replacement
                </Button>
                <Button size="sm" variant="outline" onClick={cancelEdit}>
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                disabled={!name.trim() || !text.trim()}
                onClick={() => {
                  upsert(name.trim(), text);
                  setStatus(`Added ${name.trim()}.`);
                  cancelEdit();
                }}
              >
                Add document
              </Button>
            )}
          </div>
          {status && <p className="text-xs text-muted-foreground" role="status">{status}</p>}
        </div>
      </CardContent>
    </Card>
  );
}
