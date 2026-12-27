'use client';
// All LLM calls go browser → provider with the visitor's own key, through the Vercel AI SDK.
import { generateText, stepCountIs, tool, type LanguageModel, type ModelMessage } from 'ai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { TOOL_SCHEMAS, BUSINESS_SUMMARY } from './tools';
import { TOOL_DESCRIPTIONS, TOOL_NAMES, type ToolName } from './seed';
import type { Byok } from './byok';
import type { VisitorDocs } from './docs';
import { nowLocal, fmtDate } from './time';

export function getModel(b: Byok): LanguageModel {
  const opts = { apiKey: b.apiKey, dangerouslyAllowBrowser: true } as { apiKey: string };
  switch (b.provider) {
    case 'anthropic':
      return createAnthropic({ ...opts, headers: { 'anthropic-dangerous-direct-browser-access': 'true' } })(b.model);
    case 'openai':
      return createOpenAI(opts)(b.model);
    case 'google':
      return createGoogleGenerativeAI(opts)(b.model);
    default:
      throw new Error('mock provider has no model instance');
  }
}

export interface AgentTurn {
  reply: string;
  sources: { document: string; passage: string }[];
  tools: { name: string; validation: string }[];
  alternatives?: string[];
  outcome?: string;
}

const OUTCOME: Partial<Record<ToolName, string>> = {
  book_appointment: 'booked',
  reschedule_appointment: 'rescheduled',
  cancel_appointment: 'cancelled',
  create_handoff: 'handoff',
  create_support_request: 'support request',
};

/** Live-AI receptionist: the model plans, but every action is a validated server tool call. */
export async function runAgent(opts: {
  byok: Byok;
  instructions: string;
  history: { who: 'caller' | 'agent'; text: string }[];
  callId: string;
  docs: VisitorDocs;
  signal?: AbortSignal;
}): Promise<AgentTurn> {
  const sources: AgentTurn['sources'] = [];
  const toolsUsed: AgentTurn['tools'] = [];
  let alternatives: string[] | undefined;
  let outcome: string | undefined;
  let queue = Promise.resolve();
  // serialize tool calls: each one reads and rewrites the visitor's cookie
  const callTool = (name: ToolName, args: unknown) => {
    const p = queue.then(async () => {
      const res = await fetch(`/api/tools/${name}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ args, callId: opts.callId, docs: opts.docs }),
      });
      const out = (await res.json()) as { ok: boolean; validation: string; message: string; data?: unknown; alternatives?: string[] };
      toolsUsed.push({ name, validation: out.validation });
      if (out.alternatives?.length) alternatives = out.alternatives;
      if (out.ok && OUTCOME[name]) outcome = OUTCOME[name];
      if (name === 'search_knowledge' && out.ok) {
        const d = out.data as { passages: { document: string; passage: string }[] };
        sources.push(...d.passages);
        if (d.passages.length) outcome ??= 'answered';
      }
      return out;
    });
    queue = p.then(() => undefined, () => undefined);
    return p;
  };

  const tools = Object.fromEntries(
    TOOL_NAMES.map((name) => [
      name,
      tool({ description: TOOL_DESCRIPTIONS[name], inputSchema: TOOL_SCHEMAS[name], execute: async (args: unknown) => callTool(name, args) }),
    ]),
  );
  const now = nowLocal();
  const messages: ModelMessage[] = opts.history.map((t) => ({ role: t.who === 'caller' ? 'user' : 'assistant', content: t.text }));
  const result = await generateText({
    model: getModel(opts.byok),
    instructions: `${opts.instructions}\n\nBusiness facts: ${BUSINESS_SUMMARY} Today is ${fmtDate(now.date)} (${now.date}). Use YYYY-MM-DD dates and 24h HH:MM times in tool calls. Only call book_appointment / reschedule_appointment / cancel_appointment with confirmed=true AFTER the caller said yes to the repeated details. If a tool rejects, explain the reason and offer the alternatives it returns. Plain text only, no markdown.`,
    messages,
    tools,
    stopWhen: stepCountIs(6),
    abortSignal: opts.signal,
  });
  return { reply: result.text.trim() || 'Sorry, could you say that again?', sources, tools: toolsUsed, alternatives, outcome };
}

/** One-shot text generation with the visitor's key (used for AI call summaries). */
export async function generateWithKey(byok: Byok, prompt: string): Promise<string> {
  if (byok.provider === 'mock') return `Mock AI summary: ${prompt.split('\n').filter((l) => l.startsWith('Caller:')).length} caller turns reviewed. (Deterministic test model.)`;
  const r = await generateText({ model: getModel(byok), prompt });
  return r.text.trim();
}
