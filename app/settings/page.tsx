'use client';
import { useEffect, useState } from 'react';
import { MODELS, PROVIDERS, type Provider } from '@/lib/byok';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from '@/components/ui';

export default function SettingsPage() {
  const [provider, setProvider] = useState<Provider>('anthropic');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(MODELS.anthropic[0]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    try {
      const b = JSON.parse(localStorage.getItem('byok') ?? 'null');
      if (b && b.provider in MODELS) {
        setProvider(b.provider);
        setApiKey(b.apiKey ?? '');
        setModel(b.model ?? MODELS[b.provider as Provider][0]);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const label = `${PROVIDERS.find((p) => p.id === provider)!.label} API key`;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Live AI — bring your own key</CardTitle>
          <p className="text-xs text-muted-foreground">
            With a key, the receptionist is driven by the model you choose, calling the same validated server tools and the same document search. Your key is saved only in this browser’s
            localStorage and requests go straight from your browser to the provider — it never touches this demo’s server.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label htmlFor="provider">Provider</Label>
            <select
              id="provider"
              className="mt-1 h-9 w-full rounded-md border border-border bg-white px-2 text-sm"
              value={provider}
              onChange={(e) => {
                const p = e.target.value as Provider;
                setProvider(p);
                setModel(MODELS[p][0]);
              }}
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="apikey">{label}</Label>
            <Input id="apikey" type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Paste your key" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="model">Model</Label>
            <select id="model" className="mt-1 h-9 w-full rounded-md border border-border bg-white px-2 text-sm" value={model} onChange={(e) => setModel(e.target.value)}>
              {MODELS[provider].map((m, i) => (
                <option key={m} value={m}>
                  {m}
                  {i === 0 ? ' (default)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <Button
              disabled={!apiKey.trim()}
              onClick={() => {
                localStorage.setItem('byok', JSON.stringify({ provider, apiKey: apiKey.trim(), model }));
                setMsg('Saved. The call screen now uses live AI.');
              }}
            >
              Save
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                localStorage.removeItem('byok');
                setApiKey('');
                setMsg('Cleared. The built-in receptionist is used again.');
              }}
            >
              Clear
            </Button>
          </div>
          {msg && <p className="text-xs text-emerald-700" role="status">{msg}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Without a key</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs text-muted-foreground">
          <p>Calls use the built-in deterministic receptionist: the same tools and the same retrieval, instantly — booking, rescheduling, cancelling, cited answers and handoffs all work.</p>
          <p>
            AI call summaries on the dashboard run on the author’s shared key when it is available. That path is queued and slow (seconds to minutes per answer); your own key is the fast,
            preferred path.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
