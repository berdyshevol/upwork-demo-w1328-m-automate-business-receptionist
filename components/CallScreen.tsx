'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BYOK_HINT, loadByok, type Byok } from '@/lib/byok';
import { loadDocs } from '@/lib/docs-client';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input } from './ui';
import { cn } from '@/lib/utils';

interface UiTurn {
  who: 'caller' | 'agent';
  text: string;
  sources?: { document: string; passage: string }[];
  alternatives?: string[];
  tools?: { name: string; validation: string }[];
}

type Ctx = Record<string, unknown>;

const SUGGESTIONS = [
  "I'd like to book a cut Friday at 3",
  'What are your opening hours?',
  'How much is a beard trim?',
  'Is there parking nearby?',
  "What's your refund window?",
  'Can I move it to Saturday at 10am?',
  'I want to speak to a real person',
];

/* eslint-disable @typescript-eslint/no-explicit-any */
type Recognition = any;

function newCallId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return `C-${Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')}`;
}

export function CallScreen({ instructions }: { instructions: string }) {
  const [byok, setByok] = useState<Byok | null>(null);
  const [active, setActive] = useState(false);
  const [ended, setEnded] = useState(false);
  const [callId, setCallId] = useState('');
  const [turns, setTurns] = useState<UiTurn[]>([]);
  const [ctx, setCtx] = useState<Ctx>({});
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [sttSupported, setSttSupported] = useState(true);
  const [error, setError] = useState('');

  const recRef = useRef<Recognition>(null);
  const activeRef = useRef(false);
  const micRef = useRef(true);
  const mutedRef = useRef(false);
  const speakingTextRef = useRef('');
  const sendRef = useRef<(t: string) => void>(() => {});
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setByok(loadByok());
    const w = window as any;
    setSttSupported(!!(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [turns, interim]);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
    speakingTextRef.current = '';
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (mutedRef.current || typeof window === 'undefined' || !window.speechSynthesis) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.03;
      u.lang = 'en-US';
      u.onstart = () => setSpeaking(true);
      u.onend = () => {
        setSpeaking(false);
        speakingTextRef.current = '';
      };
      u.onerror = () => setSpeaking(false);
      speakingTextRef.current = text.toLowerCase();
      setSpeaking(true);
      window.speechSynthesis.speak(u);
    },
    [],
  );

  const mode = byok ? (byok.provider === 'mock' ? 'mock' : `llm:${byok.provider}`) : 'deterministic';

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? `Request failed (${res.status})`);
    return res.json();
  };

  const startRecognition = useCallback(() => {
    const w = window as any;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR || !micRef.current || !activeRef.current) return;
    try {
      const rec: Recognition = new SR();
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onstart = () => setListening(true);
      rec.onresult = (e: any) => {
        let finalText = '';
        let interimText = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finalText += r[0].transcript;
          else interimText += r[0].transcript;
        }
        const heard = (finalText || interimText).trim().toLowerCase();
        // barge-in: the caller started talking over the reply (ignore our own voice echoing back)
        if (heard && speakingTextRef.current && !speakingTextRef.current.includes(heard) && heard.split(/\s+/).length >= 2) stopSpeaking();
        setInterim(interimText);
        if (finalText.trim()) {
          if (speakingTextRef.current && speakingTextRef.current.includes(finalText.trim().toLowerCase())) return;
          setInterim('');
          sendRef.current(finalText.trim());
        }
      };
      rec.onerror = (e: any) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          setError('Microphone permission was denied — you can keep typing instead.');
          micRef.current = false;
          setMicOn(false);
        }
      };
      rec.onend = () => {
        setListening(false);
        if (activeRef.current && micRef.current) setTimeout(() => startRecognition(), 250);
      };
      rec.start();
      recRef.current = rec;
    } catch {
      setListening(false);
    }
  }, [stopSpeaking]);

  const stopRecognition = () => {
    try {
      recRef.current?.abort?.();
    } catch {
      /* ignore */
    }
    recRef.current = null;
    setListening(false);
  };

  const start = async (): Promise<string> => {
    const id = newCallId();
    setCallId(id);
    setTurns([]);
    setCtx({});
    setEnded(false);
    setError('');
    activeRef.current = true;
    setActive(true);
    try {
      const r = await post({ action: 'start', callId: id, mode });
      setTurns([{ who: 'agent', text: r.reply }]);
      speak(r.reply);
    } catch (e) {
      setError((e as Error).message);
    }
    startRecognition();
    return id;
  };

  const end = async () => {
    activeRef.current = false;
    setActive(false);
    setEnded(true);
    stopRecognition();
    stopSpeaking();
    setInterim('');
    if (callId) await post({ action: 'end', callId, mode }).catch(() => {});
  };

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    stopSpeaking();
    let id = callId;
    if (!activeRef.current) id = await start();
    setInput('');
    const history = [...turns, { who: 'caller' as const, text }];
    setTurns(history);
    setBusy(true);
    setError('');
    try {
      const docs = loadDocs();
      let agent: UiTurn;
      if (byok && byok.provider !== 'mock') {
        const { runAgent } = await import('@/lib/llm');
        const r = await runAgent({ byok, instructions, history: history.map(({ who, text }) => ({ who, text })), callId: id, docs });
        agent = { who: 'agent', text: r.reply, sources: r.sources, alternatives: r.alternatives, tools: r.tools };
        await post({ action: 'record', callId: id, mode, record: { caller: text, agent: r.reply, outcome: r.outcome } });
      } else {
        const r = await post({ action: 'message', callId: id, mode, message: text, context: ctx, docs });
        setCtx(r.context ?? {});
        agent = { who: 'agent', text: r.reply, sources: r.sources, alternatives: r.alternatives, tools: r.tools };
      }
      setTurns((t) => [...t, agent]);
      speak(agent.text);
    } catch (e) {
      const msg = (e as Error).message || 'Something went wrong';
      setError(byok && byok.provider !== 'mock' ? `The AI provider returned an error: ${msg}. Check your key in Settings, or clear it to use the built-in receptionist.` : msg);
    } finally {
      setBusy(false);
    }
  };
  sendRef.current = send;

  const toggleMic = () => {
    const next = !micOn;
    micRef.current = next;
    setMicOn(next);
    if (next) startRecognition();
    else stopRecognition();
  };

  const toggleMute = () => {
    const next = !muted;
    mutedRef.current = next;
    setMuted(next);
    if (next) stopSpeaking();
  };

  useEffect(
    () => () => {
      activeRef.current = false;
      stopRecognition();
      if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    },
    [],
  );

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className={cn('h-2.5 w-2.5 rounded-full', active ? 'animate-pulse bg-emerald-500' : 'bg-zinc-300')} />
            <CardTitle>{active ? 'Call in progress' : ended ? 'Call ended' : 'Front desk line'}</CardTitle>
            {callId && <span className="font-mono text-xs text-muted-foreground">{callId}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {!active ? (
              <Button onClick={() => start()} size="lg">
                Start call
              </Button>
            ) : (
              <Button onClick={end} variant="destructive" size="lg">
                End call
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {byok ? (
            <Badge tone="blue">Live AI: {byok.provider === 'mock' ? 'mock (deterministic test model)' : `${byok.provider} · ${byok.model}`}</Badge>
          ) : (
            <Badge>Built-in receptionist (no model key) — same tools, same retrieval</Badge>
          )}
          <Button size="sm" variant="outline" onClick={toggleMute} aria-pressed={muted}>
            {muted ? 'Unmute voice' : 'Mute voice'}
          </Button>
          {active && sttSupported && (
            <Button size="sm" variant="outline" onClick={toggleMic} aria-pressed={!micOn}>
              {micOn ? 'Turn mic off' : 'Turn mic on'}
            </Button>
          )}
          {active && (
            <span className="text-muted-foreground">
              {speaking ? '🔊 Speaking… (talk or type to interrupt)' : busy ? 'Thinking…' : listening ? '🎙️ Listening…' : sttSupported ? 'Mic idle' : 'Voice input not supported in this browser — type below'}
            </span>
          )}
        </div>
        {!byok && (
          <p className="text-xs text-muted-foreground">
            {BYOK_HINT}{' '}
            <Link href="/settings" className="text-primary underline">
              Open Settings
            </Link>
          </p>
        )}
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-3">
        <div ref={scrollRef} data-testid="transcript" className="h-[26rem] space-y-3 overflow-y-auto rounded-md border border-border bg-muted/30 p-3">
          {!turns.length && (
            <div className="grid h-full place-items-center text-center text-sm text-muted-foreground">
              <div>
                <p className="font-medium text-foreground">Press “Start call” and speak, or just type below.</p>
                <p className="mt-1">Try booking, moving or cancelling an appointment, asking about policies, or asking for a person.</p>
              </div>
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className={cn('flex', t.who === 'caller' ? 'justify-end' : 'justify-start')}>
              <div
                data-testid={t.who === 'caller' ? 'turn-caller' : 'turn-agent'}
                className={cn('max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-sm', t.who === 'caller' ? 'bg-primary text-white' : 'border border-border bg-white')}
              >
                <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide opacity-60">{t.who === 'caller' ? 'You' : 'Robin · receptionist'}</div>
                <p className="whitespace-pre-wrap">{t.text}</p>
                {!!t.alternatives?.length && (
                  <ul data-testid="alternatives" className="mt-2 flex flex-wrap gap-1">
                    {t.alternatives.map((a) => (
                      <li key={a}>
                        <button className="rounded-full border border-primary/40 bg-primary/5 px-2 py-0.5 text-xs text-primary hover:bg-primary/10" onClick={() => send(`${a.replace(/^\w+ /, '')} please`)}>
                          {a}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {!!t.sources?.length && (
                  <div data-testid="sources" className="mt-2 space-y-1 border-t border-border pt-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Sources</div>
                    {t.sources.map((s, j) => (
                      <figure key={j} className="rounded bg-muted/60 px-2 py-1 text-xs">
                        <figcaption className="font-medium">{s.document}</figcaption>
                        <blockquote className="italic text-muted-foreground">“{s.passage}”</blockquote>
                      </figure>
                    ))}
                  </div>
                )}
                {!!t.tools?.length && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {t.tools.map((x, j) => (
                      <span key={j} className={cn('rounded px-1.5 py-0.5 font-mono text-[10px]', x.validation === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800')}>
                        {x.name}: {x.validation.split(':')[0]}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {interim && <div className="text-right text-sm italic text-muted-foreground">{interim}…</div>}
          {busy && <div className="text-sm text-muted-foreground">Robin is typing…</div>}
        </div>

        {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <Input
            aria-label="Type to the receptionist"
            placeholder={active ? 'Type instead of speaking…' : 'Type a message (starts a call)…'}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (speakingTextRef.current) stopSpeaking();
            }}
          />
          <Button type="submit" disabled={busy || !input.trim()}>
            Send
          </Button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-border bg-white px-2.5 py-1 text-xs hover:bg-muted">
              {s}
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
