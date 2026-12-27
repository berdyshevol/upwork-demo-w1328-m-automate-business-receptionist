import { RETRIEVAL_KIND } from '@/lib/retrieval';
import { Card, CardContent, CardHeader, CardTitle } from './ui';

export function HonestyNote() {
  return (
    <Card className="border-amber-200 bg-amber-50/60">
      <CardHeader>
        <CardTitle className="text-sm">What is simulated</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="list-disc space-y-1 pl-4 text-xs text-amber-950">
          <li>Your browser microphone stands in for a phone line — there is no telephony.</li>
          <li>Voice uses your browser’s built-in speech recognition and speech synthesis (Chrome or Edge recommended; use headphones so it doesn’t hear itself).</li>
          <li>The business, services, prices and other clients’ bookings are sample data.</li>
          <li>Handoffs and support requests are records on the dashboard only — nobody is paged or emailed.</li>
          <li>Retrieval actually used: {RETRIEVAL_KIND}.</li>
          <li>Your bookings, calls and logs live in a signed cookie in this browser; documents you add live in this browser’s storage. Clearing site data resets the demo.</li>
        </ul>
      </CardContent>
    </Card>
  );
}

export function ProductionMap() {
  const rows = [
    ['Browser mic + Web Speech', 'Twilio / SIP trunk into LiveKit, streaming STT and neural TTS'],
    ['Rule engine + optional BYOK model', 'LangGraph agent with the same validated tools'],
    ['Lexical BM25 chunks', 'Embeddings in Qdrant with hybrid keyword search'],
    ['Signed cookie per visitor', 'PostgreSQL for bookings and logs, Redis for call state'],
    ['Next.js route handlers on Vercel', 'Same tool APIs as services, containerised with Docker'],
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">How this maps to production (the plan)</CardTitle>
      </CardHeader>
      <CardContent>
        <table className="w-full text-xs">
          <tbody>
            {rows.map(([demo, prod]) => (
              <tr key={demo} className="border-t border-border align-top">
                <td className="py-1.5 pr-2 text-muted-foreground">{demo}</td>
                <td className="py-1.5">{prod}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
