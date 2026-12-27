import { DEFAULT_GREETING, DEFAULT_HANDOFF_RULES, DEFAULT_INSTRUCTIONS, type HandoffRule, type ToolName } from './seed';

export interface Appointment {
  ref: string;
  service: string; // service id
  date: string;
  time: string;
  name?: string;
  status: 'booked' | 'cancelled';
  createdAt: string;
  movedFrom?: string; // "YYYY-MM-DD HH:MM"
  callId?: string;
}

export interface Customer {
  id: string;
  name: string;
  note?: string;
  createdAt: string;
}

export interface Turn {
  who: 'caller' | 'agent';
  text: string;
  at: string;
}

export interface CallRecord {
  id: string;
  startedAt: string;
  endedAt?: string;
  mode: string;
  outcomes: string[];
  turns: Turn[];
}

export interface ToolLogEntry {
  id: number;
  at: string;
  callId?: string;
  tool: string;
  args: string;
  validation: string; // ok | invalid: … | rejected: … | disabled
  result: string;
  ms: number;
}

export interface Handoff {
  ref: string;
  at: string;
  callId?: string;
  reason: string;
  summary: string;
  status: 'open' | 'in progress' | 'resolved';
}

export interface SupportRequest {
  ref: string;
  at: string;
  callId?: string;
  category: string;
  summary: string;
  status: 'open' | 'resolved';
}

export interface DemoState {
  v: 1;
  appointments: Appointment[];
  customers: Customer[];
  calls: CallRecord[];
  toolLog: ToolLogEntry[];
  handoffs: Handoff[];
  support: SupportRequest[];
  instructions: string;
  greeting: string;
  handoffRules: HandoffRule[];
  disabledTools: ToolName[];
  seq: { bk: number; ho: number; sr: number; cu: number; log: number };
}

export function emptyState(): DemoState {
  return {
    v: 1,
    appointments: [],
    customers: [],
    calls: [],
    toolLog: [],
    handoffs: [],
    support: [],
    instructions: DEFAULT_INSTRUCTIONS,
    greeting: DEFAULT_GREETING,
    handoffRules: DEFAULT_HANDOFF_RULES,
    disabledTools: [],
    seq: { bk: 1001, ho: 201, sr: 301, cu: 1, log: 1 },
  };
}

export const LIMITS = { appointments: 30, customers: 20, calls: 8, turnsPerCall: 30, turnText: 300, toolLog: 40, handoffs: 15, support: 15, rules: 12 };

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function clampState(s: DemoState): DemoState {
  return {
    ...s,
    appointments: s.appointments.slice(-LIMITS.appointments),
    customers: s.customers.slice(-LIMITS.customers),
    calls: s.calls.slice(-LIMITS.calls).map((c) => ({
      ...c,
      outcomes: c.outcomes.slice(-6),
      turns: c.turns.slice(-LIMITS.turnsPerCall).map((t) => ({ ...t, text: cut(t.text, LIMITS.turnText) })),
    })),
    toolLog: s.toolLog.slice(-LIMITS.toolLog),
    handoffs: s.handoffs.slice(-LIMITS.handoffs),
    support: s.support.slice(-LIMITS.support),
    handoffRules: s.handoffRules.slice(0, LIMITS.rules),
    instructions: cut(s.instructions, 1500),
    greeting: cut(s.greeting, 400),
  };
}
