// Deterministic receptionist: rule-based understanding over the SAME validated tools and retrieval the LLM path uses.
import { z } from 'zod';
import { SERVICES, findService, serviceById, type KnowledgeDoc, type ToolName } from './seed';
import type { CallRecord, DemoState } from './state';
import { describeAppt, runTool, type ToolOutcome } from './tools';
import { bestSentence } from './retrieval';
import { fmtDate, fmtTime, nowLocal, parseWhen } from './time';

export const pendingSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('book'), service: z.string(), date: z.string(), time: z.string(), customerName: z.string().optional() }),
  z.object({ kind: z.literal('reschedule'), ref: z.string(), date: z.string(), time: z.string() }),
  z.object({ kind: z.literal('cancel'), ref: z.string() }),
  z.object({ kind: z.literal('offer_handoff'), question: z.string().max(300) }),
]);

export const contextSchema = z.object({
  pending: pendingSchema.optional(),
  draft: z.object({ service: z.string().optional(), date: z.string().optional(), time: z.string().optional() }).optional(),
  lastService: z.string().optional(),
  lastRef: z.string().optional(),
  customerName: z.string().max(60).optional(),
  lastQuery: z.string().max(300).optional(),
  rescheduling: z.string().optional(),
});

export type CallContext = z.infer<typeof contextSchema>;
export type Pending = z.infer<typeof pendingSchema>;

export interface Source {
  document: string;
  passage: string;
}

export interface EngineResult {
  state: DemoState;
  reply: string;
  alternatives?: string[];
  sources?: Source[];
  tools: { name: string; validation: string }[];
  context: CallContext;
  outcome?: string;
}

const YES = /^(yes|yeah|yep|yup|sure|correct|confirm(ed)?|ok(ay)?|please do|go ahead|do it|sounds good|that'?s right|right|perfect|absolutely|book it|definitely)\b|\b(yes|confirm)\b/;
const NO = /^(no|nope|nah|don'?t|do not|never ?mind|not now|cancel that|stop|wait)\b/;
const HUMAN = /\b(human|real person|a person|someone|somebody|staff member|team member|manager|representative|operator|receptionist in person|speak (to|with)|talk (to|with)|transfer me|call me back)\b/;

export function callSummary(call: CallRecord | undefined, extra?: string): string {
  const callerTurns = (call?.turns ?? []).filter((t) => t.who === 'caller').map((t) => t.text);
  const recent = callerTurns.slice(-3).join(' / ');
  const s = `Caller said: ${recent || '(nothing yet)'}${extra ? `. ${extra}` : ''}`;
  return s.length > 560 ? `${s.slice(0, 559)}…` : s;
}

export function respond(state0: DemoState, callId: string, message: string, ctx0: CallContext, docs: KnowledgeDoc[]): EngineResult {
  let state = state0;
  const tools: EngineResult['tools'] = [];
  const ctx: CallContext = { ...ctx0 };
  const pending = ctx.pending;
  const rescheduling = ctx.rescheduling;
  delete ctx.pending;
  delete ctx.rescheduling;
  const msg = message.trim();
  const low = msg.toLowerCase().replace(/[’]/g, "'");
  const call = state.calls.find((c) => c.id === callId);

  const tool = (name: ToolName, args: unknown): ToolOutcome => {
    const r = runTool(state, name, args, { callId, docs });
    state = r.state;
    tools.push({ name, validation: r.out.validation });
    return r.out;
  };
  const done = (reply: string, extra: Partial<EngineResult> = {}): EngineResult => ({ state, reply, tools, context: ctx, ...extra });

  const handoff = (reason: string, extraSummary?: string): EngineResult => {
    const out = tool('create_handoff', { reason, summary: callSummary(call, extraSummary) });
    if (!out.ok) return done(`I couldn't create a handoff: ${out.message}. Please try again shortly.`);
    const ref = (out.data as { ref: string }).ref;
    return done(
      `I've passed this to a team member — handoff ${ref}. Reason: ${reason}. They'll see a short summary of our call. In this demo the handoff is a record on the dashboard; nobody is actually paged.`,
      { outcome: 'handoff' },
    );
  };

  const confirmBooking = (service: string, date: string, time: string): EngineResult => {
    const s = serviceById(service)!;
    const check = tool('check_slots', { service: s.id, date, time });
    if (!check.ok) {
      ctx.draft = { service: s.id, date };
      return refusal(check);
    }
    delete ctx.draft;
    ctx.pending = { kind: 'book', service: s.id, date, time, customerName: ctx.customerName };
    return done(
      `To confirm: a ${s.name} (${s.minutes} minutes, $${s.price}) on ${fmtDate(date)} at ${fmtTime(time)}${ctx.customerName ? ` for ${ctx.customerName}` : ''}. Shall I book it?`,
    );
  };

  const refusal = (out: ToolOutcome): EngineResult => {
    if (out.validation === 'disabled') return done(`Sorry, that tool is switched off right now, so I can't do it over the phone. Would you like me to connect you with a person?`, {});
    const alts = out.alternatives ?? [];
    const reason = out.message.charAt(0).toUpperCase() + out.message.slice(1);
    return done(
      alts.length
        ? `Sorry, I can't book that: ${reason}. The nearest available times are ${alts.join(', ')}. Would one of those work?`
        : `Sorry, I can't book that: ${reason}.`,
      { alternatives: alts },
    );
  };

  // 1. Answers to a pending confirmation
  if (pending) {
    const yes = YES.test(low) && !NO.test(low);
    const no = NO.test(low);
    if (yes || no) {
      if (pending.kind === 'offer_handoff') {
        if (yes) return handoff('Question not covered by company documents', `Unanswered question: "${pending.question}"`);
        return done('No problem. Is there anything else I can help with?');
      }
      if (no) {
        const r = { book: "Okay, I won't book it.", reschedule: "Okay, I won't move it — your appointment stays as it was.", cancel: "Okay, I'll keep your appointment." }[pending.kind];
        return done(`${r} Is there anything else I can help with?`);
      }
      if (pending.kind === 'book') {
        const out = tool('book_appointment', { service: pending.service, date: pending.date, time: pending.time, customerName: pending.customerName, confirmed: true });
        if (!out.ok) {
          if (out.validation === 'disabled')
            return done(`Sorry — online booking is switched off right now, so I couldn't book that. Would you like me to connect you with a person?`, {
              context: { ...ctx, pending: { kind: 'offer_handoff', question: msg } },
            });
          ctx.draft = { service: pending.service, date: pending.date };
          return refusal(out);
        }
        const a = out.data as { ref: string; service: string; date: string; time: string };
        ctx.lastRef = a.ref;
        ctx.lastService = a.service;
        return done(
          `You're booked! Your reference is ${a.ref}: ${serviceById(a.service)?.name} on ${fmtDate(a.date)} at ${fmtTime(a.time)}. Please give 24 hours notice if you need to change it.`,
          { outcome: 'booked' },
        );
      }
      if (pending.kind === 'reschedule') {
        const out = tool('reschedule_appointment', { ref: pending.ref, date: pending.date, time: pending.time, confirmed: true });
        if (!out.ok) return refusal(out);
        ctx.lastRef = pending.ref;
        return done(`Done — ${pending.ref} is moved to ${fmtDate(pending.date)} at ${fmtTime(pending.time)}.`, { outcome: 'rescheduled' });
      }
      if (pending.kind === 'cancel') {
        const out = tool('cancel_appointment', { ref: pending.ref, confirmed: true });
        if (!out.ok) return done(`I couldn't cancel that: ${out.message}.`);
        return done(`Your appointment ${pending.ref} is cancelled. Anything else?`, { outcome: 'cancelled' });
      }
    }
  }

  // 2. Handoff rules (complex matters) — editable on the dashboard
  const rule = state.handoffRules.find((r) => r.keyword.trim() && low.includes(r.keyword.toLowerCase()));
  if (rule) return handoff(rule.reason, `Matched handoff rule "${rule.keyword}"`);

  // 3. Explicit request for a person
  if (HUMAN.test(low) && !/\b(price|cost|how much)\b/.test(low)) return handoff('Caller asked to speak to a person');

  // 4. Customer registration / lookup
  const nameMatch = msg.match(/\b(?:my name is|my name's|this is|register me as|i am called|call me)\s+([A-Za-z][A-Za-z'\-]+(?:\s+[A-Z][A-Za-z'\-]+)?)/i);
  if (nameMatch && !/\b(this is (a|an|the|about|for|urgent))\b/i.test(msg)) {
    const out = tool('register_customer', { name: nameMatch[1] });
    if (out.ok) {
      const c = out.data as { id: string; name: string };
      ctx.customerName = c.name;
      const rest = msg.replace(nameMatch[0], '').trim();
      if (rest.length < 8) return done(`Thanks, ${c.name} — you're registered as customer ${c.id}. How can I help?`);
      // otherwise fall through and handle the rest of the sentence too
    }
  }
  if (/\b(am i registered|my (customer )?(profile|record|account))\b/.test(low)) {
    if (!ctx.customerName) return done("I don't have your name yet — what name should I look up?");
    const out = tool('lookup_customer', { name: ctx.customerName });
    return done(out.ok ? `Yes — ${out.message}.` : `I couldn't find you: ${out.message}.`);
  }

  const refMatch = msg.match(/\bBK[-\s]?(\d{3,6})\b/i);
  const ref = refMatch ? `BK-${refMatch[1]}` : undefined;
  const latestRef = () =>
    ref ??
    ctx.lastRef ??
    [...state.appointments].reverse().find((a) => a.status === 'booked' && (!ctx.customerName || a.name === ctx.customerName))?.ref;
  const when = parseWhen(msg);
  const policyQuestion = /\b(policy|policies|fee|what happens|if i|notice|charge(d)? for)\b/.test(low);

  // 5. Cancel
  if (/\bcancel\b/.test(low) && !policyQuestion && (ref || /\b(my|the|it|this|that|appointment|booking)\b/.test(low))) {
    const r = latestRef();
    if (!r) return done("I couldn't find an appointment to cancel. What's the booking reference? It looks like BK-1001.");
    const look = tool('lookup_appointment', { ref: r });
    if (!look.ok) return done(`I couldn't find that: ${look.message}.`);
    const a = (look.data as Parameters<typeof describeAppt>[0][])[0];
    if (a.status === 'cancelled') return done(`${a.ref} is already cancelled.`);
    ctx.lastRef = a.ref;
    ctx.pending = { kind: 'cancel', ref: a.ref };
    return done(`Just to confirm, that's ${describeAppt(a)}. Shall I cancel it?`);
  }

  // 6. Reschedule
  const rescheduleIntent = /\b(reschedule|re-schedule|move|change|push|shift|postpone)\b/.test(low) && !policyQuestion && (ref || /\b(it|my|appointment|booking|to)\b/.test(low));
  if (rescheduleIntent || (rescheduling && (when.date || when.time) && !/\bbook\b/.test(low))) {
    const r = rescheduleIntent ? latestRef() : rescheduling;
    if (!r) return done("Which appointment should I move? Please tell me the reference, like BK-1001.");
    const look = tool('lookup_appointment', { ref: r });
    if (!look.ok) return done(`I couldn't find that: ${look.message}.`);
    const a = (look.data as Parameters<typeof describeAppt>[0][])[0];
    if (a.status === 'cancelled') return done(`${a.ref} is cancelled, so there's nothing to move. Would you like to book a new time?`);
    ctx.lastRef = a.ref;
    ctx.rescheduling = a.ref;
    if (!when.date && !when.time) return done(`Sure — what day and time would you like instead of ${fmtDate(a.date)} at ${fmtTime(a.time)}?`);
    const date = when.date ?? a.date;
    const time = when.time ?? a.time;
    const check = tool('check_slots', { service: a.service, date, time, ignoreRef: a.ref });
    if (!check.ok) {
      const alts = check.alternatives ?? [];
      return done(`Sorry, I can't move it there: ${check.message}.${alts.length ? ` The nearest available times are ${alts.join(', ')}.` : ''}`, { alternatives: alts });
    }
    delete ctx.rescheduling;
    ctx.pending = { kind: 'reschedule', ref: a.ref, date, time };
    return done(`Please confirm: move ${a.ref} (${serviceById(a.service)?.name}) from ${fmtDate(a.date)} at ${fmtTime(a.time)} to ${fmtDate(date)} at ${fmtTime(time)}?`);
  }

  // 7. Lookup
  if (ref || /\b(look ?up|find|check|when is|what time is|do i have)\b.*\b(appointment|booking)s?\b|\bmy (appointment|booking)s?\b/.test(low)) {
    const out = tool('lookup_appointment', ref ? { ref } : ctx.customerName ? { customerName: ctx.customerName } : {});
    if (!out.ok) return done(`I couldn't find anything: ${out.message}.`);
    const list = out.data as Parameters<typeof describeAppt>[0][];
    ctx.lastRef = list[list.length - 1].ref;
    return done(`I found ${list.length === 1 ? 'one appointment' : `${list.length} appointments`}: ${list.slice(-3).map(describeAppt).join('; ')}.`);
  }

  // 8. Booking (new request or continuing a draft)
  const svcInMsg = findService(low);
  const bookIntent = /\b(book|booking|appointment|schedule|reserve|get me in|fit me in|come in)\b/.test(low) && !policyQuestion;
  const continuing = !!ctx.draft && (when.date || when.time || svcInMsg) && !/\?$/.test(msg);
  if (bookIntent || continuing) {
    const draft = { ...(ctx.draft ?? {}) };
    if (svcInMsg) draft.service = svcInMsg.id;
    else if (!draft.service && ctx.lastService && /\b(that|it|one|same)\b/.test(low)) draft.service = ctx.lastService;
    if (when.date) draft.date = when.date;
    if (when.time) draft.time = when.time;
    if (when.time && !when.date && !draft.date) draft.date = nowLocal().date;
    ctx.draft = draft;
    if (!draft.service) return done(`Happy to book you in. Which service would you like? We offer ${SERVICES.map((s) => s.name).join(', ')}.`);
    if (!draft.date || !draft.time) {
      const s = serviceById(draft.service)!;
      return done(`A ${s.name} — great. What day and time would suit you?`);
    }
    ctx.lastService = draft.service;
    return confirmBooking(draft.service, draft.date, draft.time);
  }

  // 9. Availability
  if (/\b(available|availability|free|openings?|slots?|what times|any time)\b/.test(low) && when.date) {
    const s = svcInMsg ?? serviceById(ctx.lastService ?? '') ?? SERVICES[0];
    const out = tool('check_slots', { service: s.id, date: when.date, ...(when.time ? { time: when.time } : {}) });
    ctx.draft = { service: s.id, date: when.date };
    if (!out.ok) return refusal(out);
    if (when.time) {
      ctx.draft.time = when.time;
      return done(`Yes, ${out.message}. Would you like me to book it?`);
    }
    return done(`For a ${s.name}, the ${out.message}. Which would you like?`);
  }

  // 10. Prices
  if (/\b(how much|price|prices|cost|costs|charge|rates?)\b/.test(low) && (svcInMsg || /\b(services|prices|menu|list)\b/.test(low))) {
    const out = tool('service_price', svcInMsg ? { service: svcInMsg.id } : {});
    if (svcInMsg) ctx.lastService = svcInMsg.id;
    return done(svcInMsg ? `A ${out.message}.` : `Our prices: ${out.message}.`);
  }

  // 11. Opening hours
  if (/\b(hours|opening|open|close|closing|closed)\b/.test(low) && !/\b(parking|garage)\b/.test(low)) {
    const day = low.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/)?.[1];
    const out = tool('opening_hours', day ? { day } : {});
    return done(day ? `${out.message}.` : `Our opening hours are ${out.message}. Times are Central Time.`);
  }

  // 12. Support requests
  if (/\b(support request|support|problem|issue|lost|left (my|a|an)|broken|damaged|faulty|overcharged|charged twice|double charged|wrong charge)\b/.test(low)) {
    const category = /\b(charge|charged|bill|payment|overcharged)\b/.test(low)
      ? 'billing'
      : /\b(lost|left)\b/.test(low)
        ? 'lost property'
        : /\b(product|shampoo|wax|oil|broken|faulty|damaged)\b/.test(low)
          ? 'product'
          : /\b(appointment|booking)\b/.test(low)
            ? 'booking'
            : 'other';
    const out = tool('create_support_request', { category, summary: msg.slice(0, 400) });
    if (!out.ok) return done(`I couldn't log that: ${out.message}. Would you like me to connect you with a person?`, { context: { ...ctx, pending: { kind: 'offer_handoff', question: msg } } });
    return done(`I've logged support request ${(out.data as { ref: string }).ref} (${category}). The team will follow up on it.`, { outcome: 'support request' });
  }

  // 13. Small talk
  if (/^(hi|hello|hey|good (morning|afternoon|evening))\b/.test(low) && low.split(/\s+/).length <= 4) return done('Hi there! How can I help you today?');
  if (/^(thanks|thank you|cheers|bye|goodbye|that'?s all|nothing else)\b/.test(low)) return done('You’re welcome — thanks for calling Maple & Main. Have a great day!');

  // 14. Knowledge — answer ONLY from documents, never invent
  let query = msg;
  if (ctx.lastQuery && low.split(/\s+/).length <= 6 && /\b(it|that|they|those|this|there)\b/.test(low)) query = `${msg} ${ctx.lastQuery}`;
  const out = tool('search_knowledge', { query: query.slice(0, 300) });
  const hits = out.hits ?? [];
  if (out.ok && hits.length) {
    ctx.lastQuery = msg.slice(0, 200);
    const top = hits[0];
    const sentence = bestSentence(top.passage, query);
    return done(`According to our ${top.docName}: ${sentence}`, {
      sources: hits.map((h) => ({ document: h.docName, passage: h.passage })),
      outcome: 'answered',
    });
  }
  ctx.pending = { kind: 'offer_handoff', question: msg.slice(0, 300) };
  return done(
    out.validation === 'disabled'
      ? "I'm sorry, document search is switched off, so I don't know. Would you like me to connect you with a person who can help?"
      : "I'm sorry, I don't know — that isn't covered in our studio documents, and I'd rather not guess. Would you like me to connect you with a person from our team?",
    { outcome: 'unanswered' },
  );
}
