import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Extracts the text layer of an uploaded PDF and returns it. Nothing is stored: the text goes back to the visitor's browser. */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'no file' }, { status: 400 });
  if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: 'PDF is larger than 4 MB' }, { status: 413 });
  try {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const { text } = await extractText(pdf, { mergePages: true });
    const clean = String(text).replace(/[ \t]+/g, ' ').trim();
    if (!clean) return NextResponse.json({ error: 'This PDF has no text layer (scanned image?). Paste the text instead.' }, { status: 422 });
    return NextResponse.json({ text: clean.slice(0, 60_000) });
  } catch {
    return NextResponse.json({ error: 'Could not read that PDF. Try exporting it again or paste the text.' }, { status: 422 });
  }
}
