import { NextResponse } from 'next/server';
import { readState, writeState } from '@/lib/store';
import { isToolName, runTool } from '@/lib/tools';
import { effectiveDocs, parseVisitorDocs } from '@/lib/docs';

export const dynamic = 'force-dynamic';

/** Each validated business tool as its own route — used by the live-AI path (the model runs in the browser, tools run here). */
export async function POST(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!isToolName(name)) return NextResponse.json({ error: `unknown tool ${name}` }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { args?: unknown; callId?: string; docs?: unknown };
  const callId = typeof body.callId === 'string' && /^C-[A-Za-z0-9]{4,16}$/.test(body.callId) ? body.callId : undefined;
  const state = await readState();
  const { state: next, out } = runTool(state, name, body.args, { callId, docs: effectiveDocs(parseVisitorDocs(body.docs)) });
  await writeState(next);
  return NextResponse.json({ ok: out.ok, validation: out.validation, message: out.message, data: out.data, alternatives: out.alternatives });
}
