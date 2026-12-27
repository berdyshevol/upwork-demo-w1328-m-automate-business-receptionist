import type { CallRecord, DemoState, Turn } from './state';

export function upsertCall(state: DemoState, id: string, mode: string, patch: (c: CallRecord) => CallRecord): DemoState {
  const existing = state.calls.find((c) => c.id === id);
  const base: CallRecord = existing ?? { id, startedAt: new Date().toISOString(), mode, outcomes: [], turns: [] };
  const next = patch({ ...base, mode: base.mode || mode });
  return { ...state, calls: existing ? state.calls.map((c) => (c.id === id ? next : c)) : [...state.calls, next] };
}

export function turn(who: Turn['who'], text: string): Turn {
  return { who, text, at: new Date().toISOString() };
}
