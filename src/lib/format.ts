// Phone sign-ins are stored with a synthetic email such as
// "+918106508633@phone.auth.medox". These helpers keep that internal
// address out of the UI.

const PHONE_AUTH_RE = /^(\+?\d{8,15})@phone\.auth\./i;

export function isPhoneAuthEmail(email?: string | null): boolean {
  return !!email && PHONE_AUTH_RE.test(email);
}

/** "+918106508633" -> "+91 81065 08633" (other formats returned as-is). */
export function formatPhone(raw: string): string {
  const m = raw.match(/^\+?91(\d{5})(\d{5})$/);
  return m ? `+91 ${m[1]} ${m[2]}` : raw;
}

/**
 * Seller addresses are stored as a map of parts ({ line1, city, state,
 * pincode, ... }) -- older records may be a plain string. Returns readable
 * text either way ('' when empty), so it's always safe to render.
 */
export function formatAddress(addr: unknown): string {
  if (!addr) return '';
  if (typeof addr === 'string') return addr.trim();
  if (typeof addr !== 'object' || Array.isArray(addr)) return '';
  const a = addr as Record<string, unknown>;
  const ORDER = ['line1', 'line2', 'street', 'address', 'area', 'landmark', 'city', 'district', 'state', 'pincode', 'zip', 'country'];
  const keys = [...ORDER.filter((k) => k in a), ...Object.keys(a).filter((k) => !ORDER.includes(k))];
  return keys
    .map((k) => a[k])
    .filter((v): v is string | number => (typeof v === 'string' && v.trim() !== '') || typeof v === 'number')
    .map((v) => String(v).trim())
    .join(', ');
}

/** What to show under a user's name: their phone for phone sign-ins, else their email. */
export function displayContact(email?: string | null): string {
  if (!email) return '';
  const m = email.match(PHONE_AUTH_RE);
  return m ? formatPhone(m[1]) : email;
}

/** Parses numeric prices that may arrive as numbers or comma-formatted strings ("12,500"). */
export function parsePrice(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = parseFloat(value.replace(/[^\d.-]/g, ''));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/** Formats an INR amount consistently across storefront and dashboards. */
export function formatINR(value: unknown, decimals?: number): string {
  const amount = parsePrice(value);
  const rounded = Math.round(amount * 100) / 100;
  const hasCents = decimals !== undefined ? decimals > 0 : rounded % 1 !== 0;
  return `₹${rounded.toLocaleString('en-IN', {
    minimumFractionDigits: decimals ?? (hasCents ? 2 : 0),
    maximumFractionDigits: decimals ?? (hasCents ? 2 : 0),
  })}`;
}

export const PLACEHOLDER_IMAGE_DATA_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="#f3f4f6"/><text x="100" y="105" text-anchor="middle" fill="#9ca3af" font-family="sans-serif" font-size="14">No Image</text></svg>'
  );
