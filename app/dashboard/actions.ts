'use server';
import { revalidatePath } from 'next/cache';
import { readState, writeState } from '@/lib/store';
import { emptyState } from '@/lib/state';
import { DEFAULT_GREETING, DEFAULT_HANDOFF_RULES, DEFAULT_INSTRUCTIONS, TOOL_NAMES, type ToolName } from '@/lib/seed';

export async function setToolEnabled(name: string, enabled: boolean) {
  if (!(TOOL_NAMES as readonly string[]).includes(name)) return { ok: false };
  const s = await readState();
  const set = new Set(s.disabledTools);
  if (enabled) set.delete(name as ToolName);
  else set.add(name as ToolName);
  await writeState({ ...s, disabledTools: Array.from(set) });
  revalidatePath('/dashboard');
  return { ok: true };
}

export async function saveInstructions(form: FormData) {
  const s = await readState();
  const greeting = String(form.get('greeting') ?? '').trim().slice(0, 400) || DEFAULT_GREETING;
  const instructions = String(form.get('instructions') ?? '').trim().slice(0, 1500) || DEFAULT_INSTRUCTIONS;
  await writeState({ ...s, greeting, instructions });
  revalidatePath('/dashboard');
  revalidatePath('/');
}

export async function resetInstructions() {
  const s = await readState();
  await writeState({ ...s, greeting: DEFAULT_GREETING, instructions: DEFAULT_INSTRUCTIONS, handoffRules: DEFAULT_HANDOFF_RULES });
  revalidatePath('/dashboard');
}

export async function addRule(form: FormData) {
  const keyword = String(form.get('keyword') ?? '').trim().toLowerCase().slice(0, 40);
  const reason = String(form.get('reason') ?? '').trim().slice(0, 120);
  if (keyword.length < 3 || reason.length < 3) return;
  const s = await readState();
  await writeState({ ...s, handoffRules: [...s.handoffRules.filter((r) => r.keyword !== keyword), { keyword, reason }].slice(0, 12) });
  revalidatePath('/dashboard');
}

export async function removeRule(form: FormData) {
  const keyword = String(form.get('keyword') ?? '');
  const s = await readState();
  await writeState({ ...s, handoffRules: s.handoffRules.filter((r) => r.keyword !== keyword) });
  revalidatePath('/dashboard');
}

export async function setHandoffStatus(form: FormData) {
  const ref = String(form.get('ref') ?? '');
  const status = String(form.get('status') ?? '');
  if (!['open', 'in progress', 'resolved'].includes(status)) return;
  const s = await readState();
  await writeState({ ...s, handoffs: s.handoffs.map((h) => (h.ref === ref ? { ...h, status: status as 'open' } : h)) });
  revalidatePath('/dashboard');
}

export async function setSupportStatus(form: FormData) {
  const ref = String(form.get('ref') ?? '');
  const status = String(form.get('status') ?? '') === 'resolved' ? 'resolved' : 'open';
  const s = await readState();
  await writeState({ ...s, support: s.support.map((r) => (r.ref === ref ? { ...r, status } : r)) });
  revalidatePath('/dashboard');
}

export async function resetDemo() {
  await writeState(emptyState());
  revalidatePath('/dashboard');
  revalidatePath('/');
}
