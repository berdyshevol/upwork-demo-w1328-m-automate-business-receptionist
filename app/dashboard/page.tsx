import { readState } from '@/lib/store';
import { serviceById } from '@/lib/seed';
import { fmtDate, fmtShort, fmtTime } from '@/lib/time';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Textarea } from '@/components/ui';
import { DocumentsPanel } from '@/components/DocumentsPanel';
import { AiSummary } from '@/components/AiSummary';
import { ToolSwitches } from '@/components/ToolSwitches';
import { addRule, removeRule, resetDemo, resetInstructions, saveInstructions, setHandoffStatus, setSupportStatus } from './actions';

export const dynamic = 'force-dynamic';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const outcomeTone = (o: string) => (o === 'booked' || o === 'rescheduled' || o === 'answered' ? 'green' : o === 'handoff' || o === 'unanswered' ? 'amber' : o === 'cancelled' ? 'red' : 'blue');

export default async function Dashboard() {
  const s = await readState();
  const calls = [...s.calls].reverse();
  const appts = [...s.appointments].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const log = [...s.toolLog].reverse();
  const rejected = s.toolLog.filter((l) => l.validation !== 'ok').length;
  const counts = [
    ['Calls', s.calls.length],
    ['Active bookings', s.appointments.filter((a) => a.status === 'booked').length],
    ['Cancelled', s.appointments.filter((a) => a.status === 'cancelled').length],
    ['Handoffs open', s.handoffs.filter((h) => h.status !== 'resolved').length],
    ['Support requests', s.support.length],
    ['Tool calls', s.toolLog.length],
    ['Rejected / invalid', rejected],
  ] as const;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Front desk dashboard</h1>
          <p className="text-sm text-muted-foreground">Everything below is your own sandbox, stored in a signed cookie in this browser (recent history is kept; the oldest entries roll off).</p>
        </div>
        <form action={resetDemo}>
          <Button variant="outline" size="sm">Reset demo data</Button>
        </form>
      </div>

      <div data-testid="counts" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {counts.map(([label, n]) => (
          <Card key={label} className="p-3">
            <div className="text-2xl font-semibold tabular-nums">{n}</div>
            <div className="text-xs text-muted-foreground">{label}</div>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Appointments</CardTitle>
            <p className="text-xs text-muted-foreground">Your bookings. Other clients’ sample bookings block 12:30–1:30 PM every open day.</p>
          </CardHeader>
          <CardContent data-testid="appointments">
            {appts.length ? (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr><th className="py-1">Ref</th><th>Service</th><th>When</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {appts.map((a) => (
                    <tr key={a.ref} className="border-t border-border align-top">
                      <td className="py-1.5 font-mono text-xs">{a.ref}</td>
                      <td>{serviceById(a.service)?.name}{a.name && <span className="block text-xs text-muted-foreground">{a.name}</span>}</td>
                      <td>
                        {fmtDate(a.date)} at {fmtTime(a.time)}
                        {a.movedFrom && <span className="block text-xs text-muted-foreground">moved from {fmtShort(a.movedFrom.split(' ')[0], a.movedFrom.split(' ')[1])}</span>}
                      </td>
                      <td><Badge tone={a.status === 'booked' ? 'green' : 'red'}>{a.status}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-muted-foreground">No appointments yet — book one from the call screen.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Calls</CardTitle>
          </CardHeader>
          <CardContent data-testid="calls" className="space-y-2">
            {calls.length ? (
              calls.map((c) => {
                const transcript = c.turns.map((t) => `${t.who === 'caller' ? 'Caller' : 'Receptionist'}: ${t.text}`).join('\n');
                return (
                  <div key={c.id} className="rounded-md border border-border p-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-mono text-xs">{c.id}</span>
                      <span className="text-xs text-muted-foreground">{when(c.startedAt)} · {c.mode} · {c.endedAt ? 'ended' : 'open'}</span>
                      {(c.outcomes.length ? Array.from(new Set(c.outcomes)) : ['no outcome']).map((o) => (
                        <Badge key={o} tone={outcomeTone(o)}>{o}</Badge>
                      ))}
                    </div>
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-primary">Transcript ({c.turns.length} turns)</summary>
                      <ol className="mt-1 space-y-1 text-xs">
                        {c.turns.map((t, i) => (
                          <li key={i}><span className="font-semibold">{t.who === 'caller' ? 'Caller' : 'Robin'}:</span> {t.text}</li>
                        ))}
                      </ol>
                    </details>
                    <AiSummary transcript={transcript} />
                  </div>
                );
              })
            ) : (
              <p className="text-sm text-muted-foreground">No calls yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Tool execution log</CardTitle>
          <p className="text-xs text-muted-foreground">Every server-side tool call: arguments, schema/business-rule validation, result, time and duration.</p>
        </CardHeader>
        <CardContent data-testid="tool-log" className="overflow-x-auto">
          {log.length ? (
            <table className="w-full text-xs">
              <thead className="text-left text-muted-foreground">
                <tr><th className="py-1">#</th><th>Time</th><th>Tool</th><th>Arguments</th><th>Validation</th><th>Result</th><th className="text-right">ms</th></tr>
              </thead>
              <tbody>
                {log.map((l) => (
                  <tr key={l.id} className="border-t border-border align-top">
                    <td className="py-1 pr-2 tabular-nums">{l.id}</td>
                    <td className="whitespace-nowrap pr-2">{when(l.at)}</td>
                    <td className="pr-2 font-mono">{l.tool}</td>
                    <td className="max-w-[16rem] break-all pr-2 font-mono text-muted-foreground">{l.args}</td>
                    <td className="pr-2"><Badge tone={l.validation === 'ok' ? 'green' : l.validation === 'disabled' ? 'default' : 'red'}>{l.validation}</Badge></td>
                    <td className="max-w-[18rem] pr-2">{l.result}</td>
                    <td className="text-right tabular-nums">{l.ms}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted-foreground">No tool calls yet.</p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Handoffs</CardTitle></CardHeader>
          <CardContent data-testid="handoffs" className="space-y-2">
            {s.handoffs.length ? (
              [...s.handoffs].reverse().map((h) => (
                <div key={h.ref} className="rounded-md border border-border p-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs">{h.ref}</span>
                    <Badge data-testid="handoff-status" tone={h.status === 'resolved' ? 'green' : h.status === 'open' ? 'amber' : 'blue'}>{h.status}</Badge>
                    <span className="text-xs text-muted-foreground">{when(h.at)}{h.callId ? ` · ${h.callId}` : ''}</span>
                  </div>
                  <p className="mt-1 font-medium">{h.reason}</p>
                  <p className="text-xs text-muted-foreground">{h.summary}</p>
                  <div className="mt-1 flex gap-1">
                    {h.status !== 'in progress' && h.status !== 'resolved' && (
                      <form action={setHandoffStatus}><input type="hidden" name="ref" value={h.ref} /><input type="hidden" name="status" value="in progress" /><Button size="sm" variant="outline">Mark in progress</Button></form>
                    )}
                    {h.status !== 'resolved' ? (
                      <form action={setHandoffStatus}><input type="hidden" name="ref" value={h.ref} /><input type="hidden" name="status" value="resolved" /><Button size="sm" variant="outline">Mark resolved</Button></form>
                    ) : (
                      <form action={setHandoffStatus}><input type="hidden" name="ref" value={h.ref} /><input type="hidden" name="status" value="open" /><Button size="sm" variant="ghost">Reopen</Button></form>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">No handoffs yet. Ask for a person, or ask something the documents don’t cover.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Support requests</CardTitle></CardHeader>
          <CardContent data-testid="support" className="space-y-2">
            {s.support.length ? (
              [...s.support].reverse().map((r) => (
                <div key={r.ref} className="flex items-start justify-between gap-2 rounded-md border border-border p-2 text-sm">
                  <div>
                    <div className="flex items-center gap-2"><span className="font-mono text-xs">{r.ref}</span><Badge>{r.category}</Badge><Badge tone={r.status === 'open' ? 'amber' : 'green'}>{r.status}</Badge></div>
                    <p className="mt-1 text-xs">{r.summary}</p>
                  </div>
                  <form action={setSupportStatus}><input type="hidden" name="ref" value={r.ref} /><input type="hidden" name="status" value={r.status === 'open' ? 'resolved' : 'open'} /><Button size="sm" variant="outline">{r.status === 'open' ? 'Resolve' : 'Reopen'}</Button></form>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">No support requests yet. Try “I left my scarf at the studio”.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Receptionist instructions</CardTitle>
            <p className="text-xs text-muted-foreground">The greeting is used on every call. The instructions steer the live-AI receptionist; the built-in one follows fixed rules plus the handoff rules.</p>
          </CardHeader>
          <CardContent>
            <form action={saveInstructions} className="space-y-2">
              <label className="block text-xs font-medium text-muted-foreground" htmlFor="greeting">Greeting</label>
              <Textarea id="greeting" name="greeting" rows={3} defaultValue={s.greeting} />
              <label className="block text-xs font-medium text-muted-foreground" htmlFor="instructions">Instructions</label>
              <Textarea id="instructions" name="instructions" rows={6} defaultValue={s.instructions} />
              <div className="flex gap-2">
                <Button size="sm">Save instructions</Button>
                <Button size="sm" variant="ghost" formAction={resetInstructions}>Restore defaults</Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Handoff rules</CardTitle>
            <p className="text-xs text-muted-foreground">If a caller’s words contain a keyword, the call is handed to a person with that reason.</p>
          </CardHeader>
          <CardContent data-testid="handoff-rules" className="space-y-2">
            <ul className="space-y-1">
              {s.handoffRules.map((r) => (
                <li key={r.keyword} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1 text-sm">
                  <span><span className="font-mono text-xs">“{r.keyword}”</span> → {r.reason}</span>
                  <form action={removeRule}><input type="hidden" name="keyword" value={r.keyword} /><Button size="sm" variant="ghost" aria-label={`Remove rule ${r.keyword}`}>Remove</Button></form>
                </li>
              ))}
            </ul>
            <form action={addRule} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
              <Input name="keyword" aria-label="Rule keyword" placeholder="keyword, e.g. bridal" required minLength={3} />
              <Input name="reason" aria-label="Rule reason" placeholder="reason shown to staff" required minLength={3} />
              <Button size="sm" className="h-9">Add rule</Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tool switches</CardTitle>
            <p className="text-xs text-muted-foreground">Switch a tool off and the receptionist refuses that action (and the refusal is logged).</p>
          </CardHeader>
          <CardContent><ToolSwitches disabled={s.disabledTools} /></CardContent>
        </Card>
        <DocumentsPanel />
      </div>
    </div>
  );
}
