// Validated server-side business tools. Every call is schema-checked, rule-checked, and logged.
import { z } from 'zod';
import {
  BUSINESS,
  DAY_NAMES,
  OPENING_HOURS,
  SEEDED_BUSY,
  SERVICES,
  SLOT_STEP_MIN,
  TOOL_NAMES,
  findService,
  serviceById,
  type KnowledgeDoc,
  type ToolName,
} from './seed';
import type { Appointment, DemoState, Handoff, SupportRequest } from './state';
import { addDays, fmtDate, fmtShort, fmtTime, fromMin, isValidDate, nowLocal, toMin, weekday } from './time';
import { search, type Hit } from './retrieval';

const date = z.string().refine(isValidDate, 'date must be YYYY-MM-DD');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time must be HH:MM (24h)');
const ref = z.string().regex(/^BK-\d{3,6}$/i, 'ref must look like BK-1001');
const service = z.string().min(2).max(60);

export const TOOL_SCHEMAS = {
  check_slots: z.object({ service, date, time: time.optional(), ignoreRef: ref.optional() }),
  book_appointment: z.object({ service, date, time, customerName: z.string().min(2).max(60).optional(), confirmed: z.literal(true) }),
  lookup_appointment: z.object({ ref: ref.optional(), customerName: z.string().min(2).max(60).optional() }),
  reschedule_appointment: z.object({ ref, date, time, confirmed: z.literal(true) }),
  cancel_appointment: z.object({ ref, confirmed: z.literal(true) }),
  register_customer: z.object({ name: z.string().min(2).max(60), note: z.string().max(140).optional() }),
  lookup_customer: z.object({ name: z.string().min(2).max(60) }),
  service_price: z.object({ service: service.optional() }),
  opening_hours: z.object({ day: z.string().max(20).optional() }),
  create_support_request: z.object({ category: z.enum(['booking', 'billing', 'product', 'lost property', 'feedback', 'other']), summary: z.string().min(5).max(400) }),
  create_handoff: z.object({ reason: z.string().min(3).max(200), summary: z.string().min(3).max(600) }),
  search_knowledge: z.object({ query: z.string().min(2).max(300) }),
} satisfies Record<ToolName, z.ZodTypeAny>;

export interface ToolCtx {
  callId?: string;
  docs: KnowledgeDoc[];
}

export interface ToolOutcome {
  ok: boolean;
  validation: string;
  /** Short human-readable result, also written to the log. */
  message: string;
  data?: unknown;
  alternatives?: string[];
  hits?: Hit[];
}

class Reject extends Error {
  constructor(
    msg: string,
    public alternatives?: string[],
  ) {
    super(msg);
  }
}

function resolveService(name: string) {
  const s = serviceById(name) ?? findService(name);
  if (!s) throw new Reject(`unknown service "${name}". We offer ${SERVICES.map((x) => x.name).join(', ')}`);
  return s;
}

function busyBlocks(state: DemoState, d: string, ignoreRef?: string) {
  const mine = state.appointments
    .filter((a) => a.status === 'booked' && a.date === d && a.ref.toUpperCase() !== ignoreRef?.toUpperCase())
    .map((a) => ({ start: toMin(a.time), end: toMin(a.time) + (serviceById(a.service)?.minutes ?? 30), label: a.ref }));
  const seeded = OPENING_HOURS[weekday(d)] ? SEEDED_BUSY.map((b) => ({ start: toMin(b.start), end: toMin(b.end), label: b.label })) : [];
  return [...seeded, ...mine];
}

type SlotProblem = { code: 'past' | 'closed' | 'hours' | 'taken'; reason: string } | null;

function slotProblem(state: DemoState, d: string, t: string, minutes: number, ignoreRef?: string): SlotProblem {
  const now = nowLocal();
  const start = toMin(t);
  if (d < now.date || (d === now.date && start <= now.minutes)) return { code: 'past', reason: `${fmtShort(d, t)} has already passed` };
  const hours = OPENING_HOURS[weekday(d)];
  if (!hours) return { code: 'closed', reason: `that is outside our opening hours — we're closed on ${DAY_NAMES[weekday(d)]}s` };
  if (start < toMin(hours.open) || start + minutes > toMin(hours.close))
    return {
      code: 'hours',
      reason: `${fmtTime(t)} is outside our opening hours — on ${DAY_NAMES[weekday(d)]}s we're open ${fmtTime(hours.open)} to ${fmtTime(hours.close)} and a ${minutes}-minute service must finish by closing`,
    };
  if (start % SLOT_STEP_MIN !== 0) return { code: 'hours', reason: `appointments start on the hour or half hour` };
  const clash = busyBlocks(state, d, ignoreRef).find((b) => start < b.end && start + minutes > b.start);
  if (clash) return { code: 'taken', reason: `${fmtShort(d, t)} is already booked` };
  if (d > addDays(now.date, 60)) return { code: 'hours', reason: 'we only take bookings up to 60 days ahead' };
  return null;
}

/** Next free start times for a service, starting near the requested moment. */
export function alternatives(state: DemoState, d: string, t: string | undefined, minutes: number, ignoreRef?: string, count = 3): { date: string; time: string }[] {
  const now = nowLocal();
  let day = d < now.date ? now.date : d;
  const out: { date: string; time: string }[] = [];
  const pref = t ? toMin(t) : 0;
  for (let i = 0; i < 14 && out.length < count; i++, day = addDays(day, 1)) {
    const hours = OPENING_HOURS[weekday(day)];
    if (!hours) continue;
    const candidates: number[] = [];
    for (let m = toMin(hours.open); m + minutes <= toMin(hours.close); m += SLOT_STEP_MIN) candidates.push(m);
    // same day: nearest to the requested time first; later days: earliest first
    if (i === 0 && t) candidates.sort((a, b) => Math.abs(a - pref) - Math.abs(b - pref) || a - b);
    for (const m of candidates) {
      if (out.length >= count) break;
      if (!slotProblem(state, day, fromMin(m), minutes, ignoreRef)) out.push({ date: day, time: fromMin(m) });
    }
  }
  return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

function findAppt(state: DemoState, r: string): Appointment {
  const a = state.appointments.find((x) => x.ref.toUpperCase() === r.toUpperCase());
  if (!a) throw new Reject(`no appointment with reference ${r.toUpperCase()}`);
  return a;
}

export function describeAppt(a: Appointment): string {
  const s = serviceById(a.service);
  return `${a.ref}: ${s?.name ?? a.service} on ${fmtDate(a.date)} at ${fmtTime(a.time)}${a.name ? ` for ${a.name}` : ''}${a.status === 'cancelled' ? ' (cancelled)' : ''}`;
}

type Impl = (state: DemoState, args: never, ctx: ToolCtx) => { state?: DemoState; message: string; data?: unknown; hits?: Hit[] };

const IMPL: Record<ToolName, Impl> = {
  check_slots: (state, a: z.infer<typeof TOOL_SCHEMAS.check_slots>) => {
    const s = resolveService(a.service);
    if (a.time) {
      const p = slotProblem(state, a.date, a.time, s.minutes, a.ignoreRef);
      if (p) {
        const alts = alternatives(state, a.date, a.time, s.minutes, a.ignoreRef).map((x) => fmtShort(x.date, x.time));
        throw new Reject(p.reason, alts);
      }
      return { message: `${s.name} at ${fmtShort(a.date, a.time)} is available`, data: { available: true, service: s.id, date: a.date, time: a.time } };
    }
    const free = alternatives(state, a.date, undefined, s.minutes, a.ignoreRef, 6);
    return {
      message: free.length ? `free times: ${free.map((x) => fmtShort(x.date, x.time)).join(', ')}` : 'no free times in the next two weeks',
      data: { free },
    };
  },
  book_appointment: (state, a: z.infer<typeof TOOL_SCHEMAS.book_appointment>, ctx) => {
    const s = resolveService(a.service);
    const p = slotProblem(state, a.date, a.time, s.minutes);
    if (p) throw new Reject(p.reason, alternatives(state, a.date, a.time, s.minutes).map((x) => fmtShort(x.date, x.time)));
    const appt: Appointment = {
      ref: `BK-${state.seq.bk}`,
      service: s.id,
      date: a.date,
      time: a.time,
      name: a.customerName,
      status: 'booked',
      createdAt: new Date().toISOString(),
      callId: ctx.callId,
    };
    return {
      state: { ...state, appointments: [...state.appointments, appt], seq: { ...state.seq, bk: state.seq.bk + 1 } },
      message: `booked ${describeAppt(appt)}`,
      data: appt,
    };
  },
  lookup_appointment: (state, a: z.infer<typeof TOOL_SCHEMAS.lookup_appointment>) => {
    let list = state.appointments;
    if (a.ref) list = list.filter((x) => x.ref.toUpperCase() === a.ref!.toUpperCase());
    else if (a.customerName) list = list.filter((x) => x.name?.toLowerCase() === a.customerName!.toLowerCase());
    if (!list.length) throw new Reject(a.ref ? `no appointment with reference ${a.ref.toUpperCase()}` : 'no appointments found for this caller');
    return { message: list.map(describeAppt).join('; '), data: list };
  },
  reschedule_appointment: (state, a: z.infer<typeof TOOL_SCHEMAS.reschedule_appointment>) => {
    const appt = findAppt(state, a.ref);
    if (appt.status === 'cancelled') throw new Reject(`${appt.ref} is cancelled and cannot be moved`);
    const s = serviceById(appt.service)!;
    const p = slotProblem(state, a.date, a.time, s.minutes, appt.ref);
    if (p) throw new Reject(p.reason, alternatives(state, a.date, a.time, s.minutes, appt.ref).map((x) => fmtShort(x.date, x.time)));
    const moved: Appointment = { ...appt, date: a.date, time: a.time, movedFrom: `${appt.date} ${appt.time}` };
    return {
      state: { ...state, appointments: state.appointments.map((x) => (x.ref === appt.ref ? moved : x)) },
      message: `moved ${appt.ref} to ${fmtShort(a.date, a.time)}`,
      data: moved,
    };
  },
  cancel_appointment: (state, a: z.infer<typeof TOOL_SCHEMAS.cancel_appointment>) => {
    const appt = findAppt(state, a.ref);
    if (appt.status === 'cancelled') throw new Reject(`${appt.ref} is already cancelled`);
    const now = nowLocal();
    if (appt.date < now.date || (appt.date === now.date && toMin(appt.time) <= now.minutes)) throw new Reject(`${appt.ref} is in the past`);
    const c: Appointment = { ...appt, status: 'cancelled' };
    return { state: { ...state, appointments: state.appointments.map((x) => (x.ref === appt.ref ? c : x)) }, message: `cancelled ${appt.ref}`, data: c };
  },
  register_customer: (state, a: z.infer<typeof TOOL_SCHEMAS.register_customer>) => {
    const name = a.name.replace(/\b\w/g, (m) => m.toUpperCase());
    const existing = state.customers.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (existing) return { message: `${name} is already registered as ${existing.id}`, data: existing };
    const c = { id: `CU-${String(state.seq.cu).padStart(3, '0')}`, name, note: a.note, createdAt: new Date().toISOString() };
    return { state: { ...state, customers: [...state.customers, c], seq: { ...state.seq, cu: state.seq.cu + 1 } }, message: `registered ${name} as ${c.id}`, data: c };
  },
  lookup_customer: (state, a: z.infer<typeof TOOL_SCHEMAS.lookup_customer>) => {
    const c = state.customers.find((x) => x.name.toLowerCase() === a.name.toLowerCase());
    if (!c) throw new Reject(`no customer named ${a.name}`);
    const appts = state.appointments.filter((x) => x.name?.toLowerCase() === c.name.toLowerCase() && x.status === 'booked');
    return { message: `${c.name} (${c.id}), ${appts.length} upcoming appointment(s)`, data: { customer: c, appointments: appts } };
  },
  service_price: (_state, a: z.infer<typeof TOOL_SCHEMAS.service_price>) => {
    if (!a.service) return { message: SERVICES.map((s) => `${s.name} $${s.price} (${s.minutes} min)`).join(', '), data: SERVICES };
    const s = resolveService(a.service);
    return { message: `${s.name} is $${s.price} and takes about ${s.minutes} minutes`, data: s };
  },
  opening_hours: (_state, a: z.infer<typeof TOOL_SCHEMAS.opening_hours>) => {
    const line = (i: number) => {
      const h = OPENING_HOURS[i];
      return `${DAY_NAMES[i]}: ${h ? `${fmtTime(h.open)} to ${fmtTime(h.close)}` : 'closed'}`;
    };
    const idx = a.day ? DAY_NAMES.findIndex((d) => d.toLowerCase().startsWith(a.day!.toLowerCase().slice(0, 3))) : -1;
    if (idx >= 0) return { message: line(idx), data: OPENING_HOURS[idx] };
    return { message: [1, 2, 3, 4, 5, 6, 0].map(line).join('; '), data: OPENING_HOURS };
  },
  create_support_request: (state, a: z.infer<typeof TOOL_SCHEMAS.create_support_request>, ctx) => {
    const r: SupportRequest = { ref: `SR-${state.seq.sr}`, at: new Date().toISOString(), callId: ctx.callId, category: a.category, summary: a.summary, status: 'open' };
    return { state: { ...state, support: [...state.support, r], seq: { ...state.seq, sr: state.seq.sr + 1 } }, message: `logged ${r.ref} (${a.category})`, data: r };
  },
  create_handoff: (state, a: z.infer<typeof TOOL_SCHEMAS.create_handoff>, ctx) => {
    const h: Handoff = { ref: `HO-${state.seq.ho}`, at: new Date().toISOString(), callId: ctx.callId, reason: a.reason, summary: a.summary, status: 'open' };
    return { state: { ...state, handoffs: [...state.handoffs, h], seq: { ...state.seq, ho: state.seq.ho + 1 } }, message: `created ${h.ref}: ${a.reason}`, data: h };
  },
  search_knowledge: (_state, a: z.infer<typeof TOOL_SCHEMAS.search_knowledge>, ctx) => {
    const hits = search(ctx.docs, a.query);
    return {
      message: hits.length ? `${hits.length} passage(s): ${hits.map((h) => h.docName).join(', ')}` : 'no relevant passage found',
      data: { found: hits.length > 0, passages: hits.map((h) => ({ document: h.docName, passage: h.passage })) },
      hits,
    };
  },
};

const short = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function isToolName(n: string): n is ToolName {
  return (TOOL_NAMES as readonly string[]).includes(n);
}

/** Validate → check switch → apply business rules → log. Pure: returns the next state. */
export function runTool(state: DemoState, name: ToolName, rawArgs: unknown, ctx: ToolCtx): { state: DemoState; out: ToolOutcome } {
  const t0 = performance.now();
  let next = state;
  let out: ToolOutcome;
  const parsed = TOOL_SCHEMAS[name].safeParse(rawArgs ?? {});
  if (state.disabledTools.includes(name)) {
    out = { ok: false, validation: 'disabled', message: `the ${name} tool is switched off on the dashboard` };
  } else if (!parsed.success) {
    const issue = parsed.error.issues[0];
    out = { ok: false, validation: `invalid: ${issue.path.join('.') || 'args'} — ${issue.message}`, message: `invalid arguments: ${issue.path.join('.')} ${issue.message}` };
  } else {
    try {
      const r = IMPL[name](state, parsed.data as never, ctx);
      if (r.state) next = r.state;
      out = { ok: true, validation: 'ok', message: r.message, data: r.data, hits: r.hits };
    } catch (e) {
      if (e instanceof Reject) out = { ok: false, validation: `rejected: ${e.message}`, message: e.message, alternatives: e.alternatives };
      else out = { ok: false, validation: 'error', message: 'internal tool error' };
    }
  }
  const ms = Math.round((performance.now() - t0) * 100) / 100;
  const entry = {
    id: next.seq.log,
    at: new Date().toISOString(),
    callId: ctx.callId,
    tool: name,
    args: short(JSON.stringify(rawArgs ?? {})),
    validation: short(out.validation, 140),
    result: short(out.message),
    ms,
  };
  next = { ...next, toolLog: [...next.toolLog, entry], seq: { ...next.seq, log: next.seq.log + 1 } };
  return { state: next, out };
}

export const BUSINESS_SUMMARY = `${BUSINESS.name}. Services: ${SERVICES.map((s) => `${s.name} ($${s.price}, ${s.minutes} min)`).join('; ')}. Times are ${BUSINESS.timezoneLabel}.`;
