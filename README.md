# AI Voice Receptionist — Front Desk Demo

## Live demo

https://upwork-demo-w1328-m-automate-business-receptionist.vercel.app


A browser-based voice receptionist for a sample hair studio (Maple & Main Hair Studio). It demonstrates:

- **Spoken conversation in the browser** — Start/End call, Web Speech recognition with barge-in (talking or typing stops the reply), speech-synthesis replies with a mute toggle, and a typed input that gives exactly the same result.
- **Answers only from company documents, with citations** — lexical BM25 keyword search over paragraph chunks of seeded and visitor-added documents (PDF/TXT/MD upload or paste, replace, remove). Every answer shows the document name and the quoted passage. If nothing relevant is found it says it doesn't know and offers a person. It never guesses.
- **Validated server-side business tools** — `check_slots`, `book_appointment`, `lookup_appointment`, `reschedule_appointment`, `cancel_appointment`, `register_customer`, `lookup_customer`, `service_price`, `opening_hours`, `create_support_request`, `create_handoff`, `search_knowledge`. Arguments are checked against a zod schema, then business rules are applied: no double bookings, nothing outside opening hours, nothing in the past. Alternatives are offered when a request is refused. Booking, rescheduling and cancelling need an explicit "yes" after the details are repeated back (`confirmed: true` is part of the schema).
- **Human handoff** — on request, for unanswered questions, or when an editable handoff rule matches (e.g. "complaint"). The handoff record holds a reason, a short call summary and a status.
- **Dashboard** (`/dashboard`) — calls with outcomes and full transcripts, appointments, a tool execution log (tool, args, validation result, result, time, duration), handoffs, support requests, documents, editable instructions and greeting, per-tool on/off switches, handoff rules, and counts.
- **Works with no model key** — a deterministic receptionist runs the same tools and the same retrieval. With a key (Settings → Anthropic / OpenAI / Google), the Vercel AI SDK runs the model in the browser on the visitor's own key, and every action still goes through the same validated server tool routes (`/api/tools/<name>`).
- **AI call summaries** on the dashboard use the visitor's key if one is set. Without one they use the author's shared, queued endpoint, which is slow (it is used only when `DEMO_LLM_URL` is set at deploy time). If neither is available, the UI shows a hint to add a key.

## What is simulated

There is no phone line: the browser microphone stands in for one. Speech uses the browser's built-in voices. The business data and other clients' bookings are samples. Handoffs and support requests are records only. Retrieval is keyword-based (no embeddings). The call screen shows this note too.

## Where data lives

Server routes hold no state. Everything a visitor creates is kept in a signed, compressed, chunked httpOnly cookie, and the oldest history rolls off to stay under the cookie limits: appointments, customers, calls, the tool log, handoffs, support requests, instructions, tool switches and rules. Documents the visitor adds stay in the browser's `localStorage` and are sent with each question. Each visitor gets their own sandbox. Clearing site data resets it.

## How this maps to production (the plan)

| Demo | Production |
|---|---|
| Browser mic + Web Speech | Twilio / SIP into LiveKit, streaming STT + neural TTS |
| Rule engine + optional BYOK model | LangGraph agent using the same validated tools |
| BM25 keyword chunks | Embeddings in Qdrant with hybrid search |
| Signed cookie per visitor | PostgreSQL (bookings, logs) + Redis (call state) |
| Next.js route handlers | Same tool APIs as services, packaged with Docker |

## Run locally

```bash
pnpm install
pnpm dev            # http://localhost:3000
pnpm build          # production build
```

Tests (Playwright; they stub speech synthesis and never call a real model or the shared endpoint):

```bash
pnpm exec playwright install --with-deps chromium
pnpm test           # set DEMO_TEST_PORT to use a port other than 3000
```

Optional environment variables (neither is needed to run):

- `DEMO_LLM_URL` — the shared, queued AI endpoint for keyless AI summaries. It is read server-side only, and the fallback is off when it is unset.
- `STATE_SIGNING_SECRET` — the HMAC key that makes the state cookie tamper-evident. A built-in default is used when it is unset.
