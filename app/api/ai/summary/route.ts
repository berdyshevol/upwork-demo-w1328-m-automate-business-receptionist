import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// The author's shared, slow, queued endpoint. Read ONLY here, server-side. No token: the endpoint adds its own credential.
function base(): string | null {
  const url = process.env.DEMO_LLM_URL;
  return url && /^https?:\/\//.test(url) ? url.replace(/\/$/, '') : null;
}

/** Queue a job. Returns { status: 'off' | 'queued' | 'rate_limited' | 'error', id? }. */
export async function POST(req: Request) {
  const b = base();
  if (!b) return NextResponse.json({ status: 'off' });
  const { prompt } = (await req.json().catch(() => ({}))) as { prompt?: unknown };
  if (typeof prompt !== 'string' || prompt.trim().length < 5) return NextResponse.json({ status: 'error', error: 'prompt required' }, { status: 400 });
  try {
    const created = await fetch(b, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: prompt.slice(0, 3500), profile: 'simple' }),
    });
    if (created.status === 429) return NextResponse.json({ status: 'rate_limited' });
    if (!created.ok) return NextResponse.json({ status: 'error', error: `shared endpoint answered ${created.status}` });
    const { id } = (await created.json()) as { id?: number | string };
    if (id === undefined || !/^\d+$/.test(String(id))) return NextResponse.json({ status: 'error', error: 'no job id returned' });
    return NextResponse.json({ status: 'queued', id: String(id) });
  } catch {
    return NextResponse.json({ status: 'error', error: 'shared endpoint unreachable' });
  }
}

/** Poll a job once. The browser repeats this every ~2 s and gives up after ~3 minutes. */
export async function GET(req: Request) {
  const b = base();
  if (!b) return NextResponse.json({ status: 'off' });
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!/^\d{1,12}$/.test(id)) return NextResponse.json({ status: 'error', error: 'bad id' }, { status: 400 });
  try {
    const res = await fetch(`${b}/${id}`, { cache: 'no-store' });
    if (res.status === 429) return NextResponse.json({ status: 'running' });
    const job = (await res.json()) as { status?: string; response?: string; error?: string };
    if (job.status === 'running' || job.status === 'queued' || job.status === 'pending') return NextResponse.json({ status: 'running' });
    if (job.status === 'done') return NextResponse.json({ status: 'done', response: job.response ?? '' });
    return NextResponse.json({ status: 'error', error: job.error ?? `job ${job.status ?? 'failed'}` });
  } catch {
    return NextResponse.json({ status: 'error', error: 'shared endpoint unreachable' });
  }
}
