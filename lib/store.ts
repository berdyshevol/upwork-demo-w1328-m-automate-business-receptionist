// Visitor-written state lives in a signed, compressed cookie (ADR 0001) — never in server memory.
import 'server-only';
import { cookies } from 'next/headers';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { clampState, emptyState, type DemoState } from './state';

const PREFIX = 'rx_';
const CHUNK = 3500; // characters per cookie, under the 4 KB per-cookie limit
const MAX_CHUNKS = 3; // keeps the whole Cookie header well under server header limits
// Tamper-evidence only. Not a credential: it unlocks nothing and bills nothing.
const SECRET = process.env.STATE_SIGNING_SECRET || 'maple-main-demo-state-v1';

function sign(payload: string): string {
  return createHmac('sha256', SECRET).update(payload).digest('base64url').slice(0, 22);
}

export function encodeState(state: DemoState): string {
  const payload = deflateRawSync(Buffer.from(JSON.stringify(state))).toString('base64url');
  return `${sign(payload)}.${payload}`;
}

export function decodeState(raw: string): DemoState | null {
  const dot = raw.indexOf('.');
  if (dot < 0) return null;
  const sig = raw.slice(0, dot);
  const payload = raw.slice(dot + 1);
  const expect = sign(payload);
  if (sig.length !== expect.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  try {
    const parsed = JSON.parse(inflateRawSync(Buffer.from(payload, 'base64url')).toString()) as Partial<DemoState>;
    const base = emptyState();
    return { ...base, ...parsed, seq: { ...base.seq, ...(parsed.seq ?? {}) } } as DemoState;
  } catch {
    return null;
  }
}

/** Safe in any server component, action or route. Never throws on a bad cookie. */
export async function readState(): Promise<DemoState> {
  const jar = await cookies();
  let raw = '';
  for (let i = 0; i < MAX_CHUNKS + 2; i++) {
    const part = jar.get(`${PREFIX}${i}`)?.value;
    if (!part) break;
    raw += part;
  }
  if (!raw) return emptyState();
  return decodeState(raw) ?? emptyState();
}

/** Shrinks the oldest history until the encoded state fits the cookie budget. */
export function fitState(state: DemoState): { state: DemoState; encoded: string } {
  let s = clampState(state);
  let encoded = encodeState(s);
  let guard = 0;
  while (encoded.length > CHUNK * MAX_CHUNKS && guard++ < 200) {
    if (s.toolLog.length > 10) s = { ...s, toolLog: s.toolLog.slice(-(s.toolLog.length - 5)) };
    else if (s.calls.length > 2) s = { ...s, calls: s.calls.slice(1) };
    else if (s.calls.some((c) => c.turns.length > 8)) s = { ...s, calls: s.calls.map((c) => ({ ...c, turns: c.turns.slice(-8) })) };
    else if (s.appointments.length > 5) s = { ...s, appointments: s.appointments.slice(1) };
    else if (s.handoffs.length > 3 || s.support.length > 3) s = { ...s, handoffs: s.handoffs.slice(-3), support: s.support.slice(-3) };
    else s = { ...s, toolLog: s.toolLog.slice(-3), calls: s.calls.slice(-1) };
    encoded = encodeState(s);
  }
  return { state: s, encoded };
}

/** ONLY callable from a server action or a route handler. */
export async function writeState(next: DemoState): Promise<DemoState> {
  const { state, encoded } = fitState(next);
  const jar = await cookies();
  const parts: string[] = [];
  for (let i = 0; i < encoded.length; i += CHUNK) parts.push(encoded.slice(i, i + CHUNK));
  const opts = { path: '/', httpOnly: true, sameSite: 'lax' as const, maxAge: 60 * 60 * 24 * 7, secure: process.env.NODE_ENV === 'production' };
  parts.forEach((p, i) => jar.set(`${PREFIX}${i}`, p, opts));
  for (let i = parts.length; i < MAX_CHUNKS + 2; i++) {
    if (jar.get(`${PREFIX}${i}`)) jar.delete(`${PREFIX}${i}`);
  }
  return state;
}
