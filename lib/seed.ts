// Read-only seed data. Lives in code; visitor changes live in the cookie / browser.

export const BUSINESS = {
  name: 'Maple & Main Hair Studio',
  receptionist: 'Robin',
  timezone: 'America/Chicago',
  timezoneLabel: 'Central Time',
  address: 'Maple Avenue & Main Street (sample business)',
};

export interface Service {
  id: string;
  name: string;
  minutes: number;
  price: number;
  synonyms: string[];
}

export const SERVICES: Service[] = [
  { id: 'classic-cut', name: 'Classic Cut', minutes: 45, price: 38, synonyms: ['classic cut', 'haircut', 'hair cut', 'cut', 'trim my hair', 'mens cut', "men's cut"] },
  { id: 'beard-trim', name: 'Beard Trim', minutes: 20, price: 18, synonyms: ['beard trim', 'beard', 'shave', 'beard shape'] },
  { id: 'kids-cut', name: 'Kids Cut', minutes: 30, price: 24, synonyms: ['kids cut', "kid's cut", 'kid cut', 'kids', 'child', 'children', 'son', 'daughter'] },
  { id: 'color-refresh', name: 'Color Refresh', minutes: 90, price: 95, synonyms: ['color refresh', 'colour refresh', 'color', 'colour', 'dye', 'highlights', 'tint'] },
  { id: 'wash-blowdry', name: 'Wash & Blow-dry', minutes: 30, price: 30, synonyms: ['wash and blow-dry', 'wash & blow-dry', 'blow-dry', 'blow dry', 'blowdry', 'blowout', 'wash'] },
];

/** 0 = Sunday … 6 = Saturday. Times are "HH:MM" business-local. */
export const OPENING_HOURS: Record<number, { open: string; close: string } | null> = {
  0: null,
  1: { open: '09:00', close: '18:00' },
  2: { open: '09:00', close: '18:00' },
  3: { open: '09:00', close: '18:00' },
  4: { open: '09:00', close: '18:00' },
  5: { open: '09:00', close: '18:00' },
  6: { open: '09:00', close: '16:00' },
};

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Seeded busy block on every open day: other clients' bookings (sample data). */
export const SEEDED_BUSY = [{ start: '12:30', end: '13:30', label: 'Booked by another client (sample data)' }];

export const SLOT_STEP_MIN = 30;

export interface KnowledgeDoc {
  id: string;
  name: string;
  content: string;
  seeded?: boolean;
}

export const SEED_DOCS: KnowledgeDoc[] = [
  {
    id: 'seed-faq',
    name: 'Studio FAQ',
    seeded: true,
    content: `Walk-ins: We accept walk-ins when a chair is free, but booked clients are always served first. Calling ahead is the best way to avoid a wait.

Parking: Free two-hour street parking is available on Maple Avenue, and the public garage behind the bakery on Main Street charges a flat evening rate after 5 PM.

Payment: We accept cash, all major credit and debit cards, and contactless phone payments. Tips can be added on the card reader.

Accessibility: The studio is on the ground floor with step-free entry, and one styling chair lowers for wheelchair transfers.

Products: We stock our own shampoo, conditioner, styling wax and beard oil at the front desk.`,
  },
  {
    id: 'seed-booking-policy',
    name: 'Booking & Late Arrival Policy',
    seeded: true,
    content: `Changing or cancelling: Please give at least 24 hours notice to change or cancel an appointment. Appointments cancelled with less than 24 hours notice may be charged 50 percent of the service price.

Late arrivals: If you arrive more than 15 minutes late we may need to shorten the service or move you to the next free slot.

No-shows: After two missed appointments without notice, future bookings require a card on file.

Children: Children under 12 must be accompanied by an adult during their Kids Cut.`,
  },
  {
    id: 'seed-services',
    name: 'Services Guide',
    seeded: true,
    content: `Classic Cut: A consultation, precision scissor or clipper cut, and a finishing style. Takes about 45 minutes.

Beard Trim: Shape-up with clippers and straight-razor line, finished with beard oil. Takes about 20 minutes.

Color Refresh: Single-process color or gloss to refresh faded color. A patch test is required at least 48 hours before your first color service.

Wash & Blow-dry: Shampoo, conditioning treatment and a blow-dry style. Takes about 30 minutes.`,
  },
];

export const DEFAULT_GREETING = `Thanks for calling ${BUSINESS.name}, this is ${BUSINESS.receptionist}, the virtual receptionist. I can book, move or cancel appointments, give prices and hours, or answer questions about the studio. How can I help?`;

export const DEFAULT_INSTRUCTIONS = `You are ${BUSINESS.receptionist}, the friendly front-desk receptionist for ${BUSINESS.name}. Keep replies short enough to be spoken aloud (one to three sentences). Answer policy and studio questions ONLY from the search_knowledge results and name the document you used. If nothing relevant is found, say you don't know and offer to connect the caller with a person. Before booking, rescheduling or cancelling, repeat the details and wait for a clear yes. Never invent prices, times or policies.`;

export interface HandoffRule {
  keyword: string;
  reason: string;
}

export const DEFAULT_HANDOFF_RULES: HandoffRule[] = [
  { keyword: 'complaint', reason: 'Complaints are handled by the studio manager' },
  { keyword: 'allergic reaction', reason: 'Health and safety concerns go straight to a person' },
  { keyword: 'lawyer', reason: 'Legal matters are not handled by the receptionist' },
  { keyword: 'group booking', reason: 'Group bookings are quoted by the manager' },
];

export const TOOL_NAMES = [
  'check_slots',
  'book_appointment',
  'lookup_appointment',
  'reschedule_appointment',
  'cancel_appointment',
  'register_customer',
  'lookup_customer',
  'service_price',
  'opening_hours',
  'create_support_request',
  'create_handoff',
  'search_knowledge',
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

export const TOOL_DESCRIPTIONS: Record<ToolName, string> = {
  check_slots: 'Check whether a time is free, or list free times on a day',
  book_appointment: 'Write a new appointment (requires confirmation)',
  lookup_appointment: 'Find appointments by reference or customer name',
  reschedule_appointment: 'Move an appointment to a new time (requires confirmation)',
  cancel_appointment: 'Cancel an appointment (requires confirmation)',
  register_customer: 'Register a caller as a customer',
  lookup_customer: 'Look up a registered customer',
  service_price: 'Price and duration of a service',
  opening_hours: 'Opening hours for the week or a day',
  create_support_request: 'Log a support request for the team',
  create_handoff: 'Hand the call to a human with a summary',
  search_knowledge: 'Keyword search over company documents',
};

export function findService(text: string): Service | undefined {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9&'\- ]/g, ' ').replace(/\s+/g, ' ')} `;
  const byId = SERVICES.find((s) => s.id === text.trim().toLowerCase() || s.name.toLowerCase() === text.trim().toLowerCase());
  if (byId) return byId;
  // longest synonym first so "kids cut" beats "cut"
  const pairs = SERVICES.flatMap((s) => s.synonyms.map((syn) => ({ s, syn }))).sort((a, b) => b.syn.length - a.syn.length);
  for (const { s, syn } of pairs) {
    if (t.includes(` ${syn} `) || t.includes(` ${syn}s `)) return s;
  }
  return undefined;
}

export function serviceById(id: string): Service | undefined {
  return SERVICES.find((s) => s.id === id);
}
