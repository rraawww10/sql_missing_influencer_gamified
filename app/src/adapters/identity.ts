// Who is playing on this device. With an analytics server the student has an ACCOUNT (adapters/account.ts): they sign up
// with name, NxtWave ID, email and a password, or log in with ID + password, and the server's session `token` is kept
// here with the identity. A build without a server has no accounts: name, ID and email are simply typed once.
//   * The NxtWave ID is the unique key: events go out as user_id "lms:<ID>", so the analytics server files everything
//     (progress, time, feedback) under that ID, and only the logged-in student can read or add to it.
//   * The name replaces "intern" in the story and Kaal's lines (personalize / firstName below).
//   * The email is required: "Forgot your NxtWave ID?" and "Forgot password" use it.
// Kept in localStorage, which every episode site shares (one host, one path prefix - see README §Shipping),
// so the student is asked once per device, not once per episode.
import type { AuthProvider, GameUser } from '../ports/auth';

export interface Identity { id: string; name: string; email: string; at: string; token?: string }   // token: the server session (account builds)
// What this device has stored. An identity saved before the email was asked has none (email: null): it is incomplete,
// and the start screen asks for the email only (ui/identity/IdentityGate.tsx).
export type SavedIdentity = Omit<Identity, 'email'> & { email: string | null };

const KEY = 'tmi.identity.v1';
type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

// Case-insensitive (stored upper-case); letters, digits and . _ @ - only, 3-64 characters. Same rule as the server.
export function normalizeId(v: string): string | null {
  const id = v.trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9._@-]{2,63}$/.test(id) ? id : null;
}
export function normalizeName(v: string): string | null {
  const n = v.normalize('NFC').replace(/\s+/g, ' ').trim();
  return n.length >= 2 && n.length <= 60 && /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u.test(n) ? n : null;
}

// Students sign up with name + email only (2026-11-24). The server keys every student by an ID, so the ID is made from
// the email: upper-cased, any character the ID rule does not allow becomes "_", and a rare email longer than 64
// characters is cut and given a short hash. The same email always gives the same ID, so signing up twice just logs in.
export function idFromEmail(email: string): string {
  let id = email.trim().toUpperCase().replace(/[^A-Z0-9._@-]/g, '_');
  if (!/^[A-Z0-9]/.test(id)) id = `E${id}`;
  if (id.length > 64) {
    let h = 0x811c9dc5;
    for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    id = `${id.slice(0, 55)}-${h.toString(16).toUpperCase().padStart(8, '0')}`;
  }
  return id;
}

// The second-choice ID for an email whose first-choice ID is already taken by an account the server cannot find by
// email: before 2026-11-24 some people typed their email into the NxtWave ID box, which made an account whose ID is
// the email but whose email is empty. Signing up again then fails ("no account"), so the game signs up with this ID
// instead. It has no "@", so the server always finds it by ID too; the same email always gives the same one.
export function altIdFromEmail(email: string): string {
  return idFromEmail(email.trim().replace(/@/g, '.at.'));
}

// Trimmed and lower-cased; something@domain.tld with no spaces, at most 120 characters. Same rule as the server.
export function normalizeEmail(v: string): string | null {
  const e = v.trim().toLowerCase();
  return e.length <= 120 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*\.[^\s@.]{2,}$/.test(e) ? e : null;
}

// A WhatsApp number, asked once at sign-up (since 2026-11-26) so the team can contact the student. An Indian mobile
// number is 10 digits starting 6-9: spaces, dashes, dots and brackets are dropped and a leading +91, 91 or 0 is removed,
// so "+91 98765-43210" becomes "9876543210". A number from another country must start with "+" and its country code
// and stays that way. Same rule as the server. The number goes to the server only: it is NOT kept on this device.
export function normalizePhone(v: string): string | null {
  const d = v.replace(/[\s().-]/g, '');
  const m = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(d);
  if (m) return m[1]!;
  return /^\+(?!91)[1-9]\d{7,14}$/.test(d) ? d : null;
}

export function loadSavedIdentity(kv: Pick<KV, 'getItem'> = localStorage): SavedIdentity | null {
  try {
    const v = JSON.parse(kv.getItem(KEY) ?? 'null') as Partial<Identity> | null;
    if (!v || typeof v.id !== 'string' || typeof v.name !== 'string' || normalizeId(v.id) !== v.id || !normalizeName(v.name)) return null;
    return { id: v.id, name: v.name, email: typeof v.email === 'string' ? normalizeEmail(v.email) : null, at: typeof v.at === 'string' ? v.at : '',
      ...(typeof v.token === 'string' && /^[0-9a-f]{64}$/.test(v.token) ? { token: v.token } : {}) };
  } catch { return null; }
}
// The signed-in student: logged in on the server (a token: the email is optional there since 2026-11-19), or, in a build
// without a server, a stored identity that is complete (it has an email). Anything less is nobody yet.
export function loadIdentity(kv: Pick<KV, 'getItem'> = localStorage): Identity | null {
  const v = loadSavedIdentity(kv);
  return v && (v.email || v.token) ? { ...v, email: v.email ?? '' } : null;
}
export function saveIdentity(i: Identity, kv: Pick<KV, 'setItem'> = localStorage) {
  try { kv.setItem(KEY, JSON.stringify(i)); } catch { /* storage blocked: this page still works, the next one asks again */ }
}
export function clearIdentity(kv: Pick<KV, 'removeItem'> = localStorage) {
  try { kv.removeItem(KEY); } catch { /* ignore */ }
}

// The name the story uses: first word of what they typed ("Priya Sharma" → "Priya")
export const firstName = (i: Identity | null) => i?.name.split(' ')[0] ?? '';

// Who is playing, for the rest of the app. Before the start screen has run (tests, dev harness) the fallback is used.
export class IdentityAuth implements AuthProvider {
  constructor(private readonly fallback: AuthProvider, private readonly kv: Pick<KV, 'getItem'> = localStorage) {}
  async currentUser(): Promise<GameUser> {
    const i = loadIdentity(this.kv);
    if (!i) return this.fallback.currentUser();
    return { id: `lms:${i.id}`, displayName: i.name, provider: 'lms', lmsUserId: i.id };
  }
}

// ---------------------------------------------------------------- the name inside story text
// Story text says "[[name]]" where a character addresses the student (content/sessions/src/*.yaml); Kaal's lines say "{you}".
let current: Identity | null = null;
export function setCurrentIdentity(i: Identity | null) { current = i; }
export function currentIdentity() { return current; }
export function personalize(text: string, fallback = 'partner'): string {
  const n = firstName(current) || fallback;
  return text.replace(/\[\[name\]\]/g, n).replace(/\{you\}/g, n);
}
