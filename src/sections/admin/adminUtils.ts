// Shared helpers for the admin dashboard tabs.

export const inr = (n: number) =>
  `₹${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const inrCompact = (n: number) => {
  const v = Number(n) || 0;
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(v >= 1e8 ? 0 : 1)}Cr`;
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(v >= 1e6 ? 0 : 1)}L`;
  if (v >= 1e3) return `₹${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}k`;
  return `₹${Math.round(v)}`;
};

export type RangeKey = '7d' | '30d' | '90d' | 'all';
export const RANGES: { key: RangeKey; label: string; days: number | null }[] = [
  { key: '7d', label: '7 days', days: 7 },
  { key: '30d', label: '30 days', days: 30 },
  { key: '90d', label: '90 days', days: 90 },
  { key: 'all', label: 'All time', days: null },
];

export const DAY_MS = 24 * 60 * 60 * 1000;

export const orderTime = (o: any) => {
  const t = new Date(o?.createdAt || 0).getTime();
  return Number.isFinite(t) ? t : 0;
};

/** Orders that count as sales (cancelled ones are excluded from revenue). */
export const isSale = (o: any) => o?.status !== 'Cancelled' && o?.status !== 'Rejected';

export const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Orders within [now - days, now]; `null` days = everything. */
export function inRange(orders: any[], days: number | null, offsetDays = 0) {
  if (days === null) return offsetDays ? [] : orders;
  const end = Date.now() - offsetDays * DAY_MS;
  const start = end - days * DAY_MS;
  return orders.filter((o) => {
    const t = orderTime(o);
    return t > start && t <= end;
  });
}

/** % change, or null when there's no previous baseline to compare against. */
export function pctChange(curr: number, prev: number): number | null {
  if (!prev) return curr ? null : 0;
  return ((curr - prev) / prev) * 100;
}

export const shortDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—';

export const relTime = (iso?: string) => {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return shortDate(iso);
};

/** Download rows as a CSV file (Excel-friendly: BOM + quoted cells). */
export function downloadCsv(filename: string, header: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    // Guard against CSV/formula injection when the file is opened in Excel.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const productStock = (p: any): number => {
  if (Array.isArray(p?.variants) && p.variants.length > 0) {
    return p.variants.reduce((s: number, v: any) => s + (Number(v.stock) || 0), 0);
  }
  return Number(p?.stock) || 0;
};

export const LOW_STOCK = 5;
