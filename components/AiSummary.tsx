'use client';
import { useRef, useState } from 'react';
import { BYOK_HINT, SHARED_PROGRESS, loadByok } from '@/lib/byok';
import { Button } from './ui';

const LIMIT_MS = 180_000;

export function AiSummary({ transcript }: { transcript: string }) {
  const [state, setState] = useState<'idle' | 'working' | 'shared' | 'done' | 'hint' | 'error'>('idle');
  const [text, setText] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const cancelled = useRef(false);

  const prompt = `Summarise this receptionist phone call for the studio manager in 2-3 sentences: what the caller wanted, what was done (bookings, changes, handoffs), and any follow-up needed.\n\n${transcript}`.slice(0, 3500);

  const run = async () => {
    cancelled.current = false;
    setText('');
    const byok = loadByok();
    if (byok) {
      setState('working');
      try {
        const { generateWithKey } = await import('@/lib/llm');
        setText(await generateWithKey(byok, prompt));
        setState('done');
      } catch (e) {
        setText(`The provider returned an error: ${(e as Error).message}`);
        setState('error');
      }
      return;
    }
    setState('shared');
    const t0 = Date.now();
    try {
      const q = await (await fetch('/api/ai/summary', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt }) })).json();
      if (q.status === 'off') return setState('hint');
      if (q.status === 'rate_limited') {
        setText('The shared key is busy right now (rate-limited). Please retry in a minute, or add your own key in Settings.');
        return setState('error');
      }
      if (q.status !== 'queued') {
        setText(q.error ?? 'The shared endpoint is unavailable.');
        return setState('error');
      }
      while (!cancelled.current) {
        if (Date.now() - t0 > LIMIT_MS) {
          setText('Gave up after 3 minutes — the shared queue is long right now. Try again later, or add your own key in Settings for instant replies.');
          return setState('error');
        }
        await new Promise((r) => setTimeout(r, 2000));
        setElapsed(Math.round((Date.now() - t0) / 1000));
        const j = await (await fetch(`/api/ai/summary?id=${encodeURIComponent(q.id)}`)).json();
        if (j.status === 'done') {
          setText(j.response);
          return setState('done');
        }
        if (j.status !== 'running') {
          setText(j.error ?? 'The job failed.');
          return setState('error');
        }
      }
    } catch {
      setText('Could not reach the shared endpoint.');
      setState('error');
    }
  };

  return (
    <div className="mt-2 space-y-1">
      <Button size="sm" variant="secondary" onClick={run} disabled={state === 'working' || state === 'shared'}>
        AI summary
      </Button>
      {state === 'working' && <p className="text-xs text-muted-foreground">Summarising with your key…</p>}
      {state === 'shared' && (
        <p className="text-xs text-muted-foreground">
          {SHARED_PROGRESS} {elapsed > 0 && `(${elapsed}s)`}
        </p>
      )}
      {state === 'hint' && <p className="text-xs text-amber-800">{BYOK_HINT}</p>}
      {(state === 'done' || state === 'error') && (
        <p data-testid="ai-summary" className={state === 'error' ? 'text-xs text-rose-800' : 'rounded bg-sky-50 px-2 py-1 text-xs text-sky-950'}>
          {text}
        </p>
      )}
    </div>
  );
}
