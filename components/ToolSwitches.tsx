'use client';
import { useState, useTransition } from 'react';
import { TOOL_DESCRIPTIONS, TOOL_NAMES } from '@/lib/seed';
import { setToolEnabled } from '@/app/dashboard/actions';

export function ToolSwitches({ disabled }: { disabled: string[] }) {
  const [off, setOff] = useState(new Set(disabled));
  const [pending, start] = useTransition();
  const [status, setStatus] = useState('');
  return (
    <div data-testid="tool-switches" className="space-y-1">
      <ul className="grid gap-1 sm:grid-cols-2">
        {TOOL_NAMES.map((name) => {
          const enabled = !off.has(name);
          return (
            <li key={name} className="flex items-start gap-2 rounded-md border border-border px-2 py-1.5">
              <input
                id={`sw-${name}`}
                type="checkbox"
                aria-label={name}
                className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
                checked={enabled}
                onChange={(e) => {
                  const next = new Set(off);
                  if (e.target.checked) next.delete(name);
                  else next.add(name);
                  setOff(next);
                  setStatus('Saving…');
                  start(async () => {
                    const r = await setToolEnabled(name, e.target.checked);
                    setStatus(r.ok ? 'Saved' : 'Could not save');
                  });
                }}
              />
              <label htmlFor={`sw-${name}`} className="text-xs">
                <span className="font-mono font-medium">{name}</span>
                <span className="block text-muted-foreground">{TOOL_DESCRIPTIONS[name]}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <p data-testid="switch-status" className="h-4 text-xs text-muted-foreground" aria-live="polite">
        {pending ? 'Saving…' : status}
      </p>
    </div>
  );
}
