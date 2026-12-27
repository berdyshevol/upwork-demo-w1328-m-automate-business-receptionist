import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readState, writeState } from '@/lib/store';
import { contextSchema, respond } from '@/lib/engine';
import { effectiveDocs, parseVisitorDocs } from '@/lib/docs';
import { upsertCall, turn } from '@/lib/calls';

export const dynamic = 'force-dynamic';

const body = z.object({
  action: z.enum(['start', 'message', 'end', 'record']),
  callId: z.string().regex(/^C-[A-Za-z0-9]{4,16}$/),
  mode: z.string().max(40).default('deterministic'),
  message: z.string().max(600).optional(),
  context: contextSchema.default({}),
  docs: z.unknown().optional(),
  // LLM path: the browser ran the model; the server only records the turns and outcome
  record: z
    .object({ caller: z.string().max(600), agent: z.string().max(1200), outcome: z.string().max(40).optional() })
    .optional(),
});

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'bad request' }, { status: 400 });
  const { action, callId, mode, message, context, record } = parsed.data;
  let state = await readState();

  if (action === 'start') {
    const greeting = state.greeting;
    state = upsertCall(state, callId, mode, (c) => ({ ...c, turns: c.turns.length ? c.turns : [turn('agent', greeting)] }));
    await writeState(state);
    return NextResponse.json({ reply: greeting, context: {}, tools: [] });
  }

  if (action === 'end') {
    state = upsertCall(state, callId, mode, (c) => ({ ...c, endedAt: new Date().toISOString() }));
    await writeState(state);
    return NextResponse.json({ ok: true });
  }

  if (action === 'record') {
    if (!record) return NextResponse.json({ error: 'record required' }, { status: 400 });
    state = upsertCall(state, callId, mode, (c) => ({
      ...c,
      turns: [...c.turns, turn('caller', record.caller), turn('agent', record.agent)],
      outcomes: record.outcome ? [...c.outcomes, record.outcome] : c.outcomes,
    }));
    await writeState(state);
    return NextResponse.json({ ok: true });
  }

  const text = (message ?? '').trim();
  if (!text) return NextResponse.json({ error: 'message required' }, { status: 400 });
  const docs = effectiveDocs(parseVisitorDocs(parsed.data.docs));
  state = upsertCall(state, callId, mode, (c) => ({ ...c, turns: [...c.turns, turn('caller', text)] }));
  const r = respond(state, callId, text, context, docs);
  state = upsertCall(r.state, callId, mode, (c) => ({
    ...c,
    turns: [...c.turns, turn('agent', r.reply)],
    outcomes: r.outcome ? [...c.outcomes, r.outcome] : c.outcomes,
  }));
  await writeState(state);
  return NextResponse.json({ reply: r.reply, alternatives: r.alternatives, sources: r.sources, tools: r.tools, context: r.context, outcome: r.outcome });
}
