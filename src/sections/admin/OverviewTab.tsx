'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  ArrowUpRight, ArrowDownRight, IndianRupee, ShoppingBag, Users, Receipt,
  AlertTriangle, Store, PackageX, PackageMinus, Truck, CreditCard, RefreshCw, ChevronRight, CheckCircle2, Loader2,
} from 'lucide-react';
import api from '@/lib/api';
import { StatGridSkeleton, Skeleton } from '@/components/Skeleton';
import {
  inr, inrCompact, RANGES, RangeKey, DAY_MS, orderTime, isSale, startOfDay, inRange, pctChange,
  shortDate, relTime, productStock, LOW_STOCK,
} from './adminUtils';

type NavTarget = 'vendors' | 'all-orders' | 'inventory' | 'customers';

interface OverviewTabProps {
  orders: any[];
  vendors: any[];
  products: any[];
  attention: any[];
  isFetching: boolean;
  onNavigate: (tab: NavTarget) => void;
  onRefresh: () => void;
}

/* ───────────────────────── KPI tile ───────────────────────── */

function Kpi({ label, value, delta, icon: Icon, hint }: { label: string; value: string; delta: number | null | undefined; icon: React.ElementType; hint?: string }) {
  const up = (delta ?? 0) >= 0;
  return (
    <div className="bg-white rounded-2xl border border-line p-5">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium text-text-muted">{label}</span>
        <span className="w-8 h-8 rounded-lg bg-gray-100 text-gray-600 grid place-items-center"><Icon className="w-4 h-4" /></span>
      </div>
      <div className="mt-2 text-[26px] font-semibold text-ink tabular-nums leading-tight">{value}</div>
      <div className="mt-1.5 h-5 text-[12.5px] flex items-center gap-1">
        {delta === undefined ? (
          <span className="text-text-muted">{hint || 'All time'}</span>
        ) : delta === null ? (
          <span className="text-text-muted">No previous data</span>
        ) : (
          <>
            <span className={`inline-flex items-center gap-0.5 font-semibold ${up ? 'text-emerald-700' : 'text-red-600'}`}>
              {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
              {Math.abs(delta).toFixed(delta !== 0 && Math.abs(delta) < 10 ? 1 : 0)}%
            </span>
            <span className="text-text-muted">vs previous period</span>
          </>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────── Revenue chart ─────────────────────── */

function RevenueChart({ orders, days }: { orders: any[]; days: number }) {
  const [hover, setHover] = useState<number | null>(null);

  const buckets = useMemo(() => {
    const today = startOfDay(Date.now());
    const arr = Array.from({ length: days }, (_, i) => ({ t: today - (days - 1 - i) * DAY_MS, revenue: 0, orders: 0 }));
    const first = arr[0].t;
    for (const o of orders) {
      if (!isSale(o)) continue;
      const idx = Math.floor((startOfDay(orderTime(o)) - first) / DAY_MS);
      if (idx >= 0 && idx < days) {
        arr[idx].revenue += Number(o.totalAmount) || 0;
        arr[idx].orders += 1;
      }
    }
    return arr;
  }, [orders, days]);

  const max = Math.max(1, ...buckets.map((b) => b.revenue));
  // Round the axis top to a "nice" number so gridlines land on clean values.
  const mag = Math.pow(10, Math.floor(Math.log10(max)));
  const niceMax = Math.ceil(max / mag) * mag;
  const ticks = [0, 0.5, 1].map((f) => niceMax * f);

  const W = 720, H = 220, padL = 44, padB = 22, padT = 8;
  const plotW = W - padL, plotH = H - padB - padT;
  const slot = plotW / days;
  const barW = Math.max(2, Math.min(28, slot - 2)); // 2px gap between bars
  const labelEvery = days <= 7 ? 1 : days <= 30 ? 5 : 15;
  const total = buckets.reduce((s, b) => s + b.revenue, 0);
  const h = hover !== null ? buckets[hover] : null;

  return (
    <div className="bg-white rounded-2xl border border-line p-5">
      <div className="flex items-end justify-between gap-4 mb-3">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">Daily revenue</h3>
          <p className="text-[12.5px] text-text-muted">Last {days} days · excludes cancelled orders</p>
        </div>
        <div className="text-right">
          <div className="text-[20px] font-semibold text-ink tabular-nums">{inr(total)}</div>
          <div className="text-[12px] text-text-muted">total in period</div>
        </div>
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`Daily revenue for the last ${days} days`}>
          {/* recessive grid + y labels */}
          {ticks.map((v) => {
            const y = padT + plotH - (v / niceMax) * plotH;
            return (
              <g key={v}>
                <line x1={padL} x2={W} y1={y} y2={y} stroke="#e6e8ec" strokeWidth={1} />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#6b7280">{inrCompact(v)}</text>
              </g>
            );
          })}
          {buckets.map((b, i) => {
            const bh = (b.revenue / niceMax) * plotH;
            const x = padL + i * slot + (slot - barW) / 2;
            const y = padT + plotH - bh;
            const active = hover === i;
            return (
              <g key={b.t}>
                {b.revenue > 0 && (
                  // 4px rounded top, square at the baseline
                  <path
                    d={`M${x},${padT + plotH} L${x},${y + Math.min(4, bh)} Q${x},${y} ${x + Math.min(4, barW / 2)},${y} L${x + barW - Math.min(4, barW / 2)},${y} Q${x + barW},${y} ${x + barW},${y + Math.min(4, bh)} L${x + barW},${padT + plotH} Z`}
                    fill={active ? '#c29e2c' : '#1f2329'}
                    opacity={hover === null || active ? 1 : 0.55}
                  />
                )}
                {/* generous invisible hit target */}
                <rect
                  x={padL + i * slot} y={padT} width={slot} height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                />
                {(i % labelEvery === 0 || i === days - 1) && (
                  <text x={padL + i * slot + slot / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="#6b7280">
                    {new Date(b.t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {h && hover !== null && (
          <div
            className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg bg-ink text-white px-3 py-2 text-[12px] shadow-lg whitespace-nowrap"
            style={{ left: `${((padL + hover * slot + slot / 2) / W) * 100}%` }}
          >
            <div className="font-medium">{new Date(h.t).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
            <div className="tabular-nums">{inr(h.revenue)} · {h.orders} {h.orders === 1 ? 'order' : 'orders'}</div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────── Payment issues ─────────────────────── */

const ISSUE_LABEL: Record<string, string> = {
  error: 'Paid, order not created',
  refund_pending: 'Refund in progress',
  refund_failed: 'Refund failed',
  amount_mismatch: 'Amount mismatch',
};

function PaymentIssues({ items, onDone }: { items: any[]; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (items.length === 0) return null;

  const act = async (id: string, action: 'reconcile' | 'refund') => {
    if (action === 'refund' && !window.confirm('Refund this payment to the customer? This cannot be undone.')) return;
    setBusy(id + action);
    try {
      const { data } = await api.post(`/payments/intents/${encodeURIComponent(id)}/${action}`);
      if (action === 'reconcile') {
        toast.success(data?.outcome === 'not_paid' ? `Not paid on Cashfree (${data.cashfreeStatus})` : 'Reconciled — order created');
      } else {
        toast.success('Refund started');
      }
      onDone();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Action failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-red-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-red-100 bg-red-50/60 flex items-center gap-2.5">
        <CreditCard className="w-4 h-4 text-red-600" />
        <h3 className="text-[15px] font-semibold text-ink">Payment issues</h3>
        <span className="text-[12px] font-semibold text-red-700 bg-red-100 rounded-full px-2 py-0.5">{items.length}</span>
        <span className="ml-auto text-[12.5px] text-text-muted">Customers may have been charged without an order</span>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[12px] text-text-muted border-b border-line">
            <th className="py-2.5 px-5 font-medium">Customer</th>
            <th className="py-2.5 px-5 font-medium">Amount</th>
            <th className="py-2.5 px-5 font-medium">Problem</th>
            <th className="py-2.5 px-5 font-medium">When</th>
            <th className="py-2.5 px-5 font-medium text-right">Action</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className="border-b border-line last:border-0">
              <td className="py-3 px-5 text-ink truncate max-w-[220px]">{i.customerEmail || i.customerId}</td>
              <td className="py-3 px-5 tabular-nums font-medium">{inr(i.paidAmount ?? i.totalAmount)}</td>
              <td className="py-3 px-5">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] text-red-700">
                  <AlertTriangle className="w-3.5 h-3.5" /> {ISSUE_LABEL[i.status] || i.status}
                </span>
                {i.error && <div className="text-[11.5px] text-text-muted truncate max-w-[260px]">{i.error}</div>}
              </td>
              <td className="py-3 px-5 text-text-muted text-[12.5px]">{relTime(i.createdAt)}</td>
              <td className="py-3 px-5 text-right whitespace-nowrap">
                {i.status === 'error' && (
                  <button
                    onClick={() => act(i.id, 'reconcile')}
                    disabled={!!busy}
                    className="pressable h-8 px-3 rounded-lg border border-line bg-white text-[12.5px] font-medium hover:bg-gray-50 disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {busy === i.id + 'reconcile' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Reconcile
                  </button>
                )}
                {['refund_failed', 'refund_pending', 'amount_mismatch'].includes(i.status) && (
                  <button
                    onClick={() => act(i.id, 'refund')}
                    disabled={!!busy}
                    className="pressable h-8 px-3 rounded-lg bg-ink text-white text-[12.5px] font-medium hover:bg-black disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {busy === i.id + 'refund' && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Refund
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ─────────────────────────── Tab ─────────────────────────── */

const STATUS_META: Record<string, { color: string; label: string }> = {
  Approved: { color: '#2563eb', label: 'To deliver' },
  Delivered: { color: '#059669', label: 'Delivered' },
  Cancelled: { color: '#9ca3af', label: 'Cancelled' },
};

export default function OverviewTab({ orders, vendors, products, attention, isFetching, onNavigate, onRefresh }: OverviewTabProps) {
  const router = useRouter();
  const [range, setRange] = useState<RangeKey>('30d');
  const days = RANGES.find((r) => r.key === range)!.days;

  const stats = useMemo(() => {
    const curr = inRange(orders, days);
    const prev = days === null ? [] : inRange(orders, days, days);
    const sum = (list: any[]) => list.filter(isSale).reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
    const count = (list: any[]) => list.filter(isSale).length;
    const customers = (list: any[]) => new Set(list.filter(isSale).map((o) => o.customerId)).size;
    const rev = sum(curr), prevRev = sum(prev);
    const cnt = count(curr), prevCnt = count(prev);
    const aov = cnt ? rev / cnt : 0, prevAov = prevCnt ? prevRev / prevCnt : 0;
    const cust = customers(curr), prevCust = customers(prev);
    const cmp = (a: number, b: number) => (days === null ? undefined : pctChange(a, b));
    return {
      curr,
      revenue: { value: rev, delta: cmp(rev, prevRev) },
      orders: { value: cnt, delta: cmp(cnt, prevCnt) },
      aov: { value: aov, delta: cmp(aov, prevAov) },
      customers: { value: cust, delta: cmp(cust, prevCust) },
    };
  }, [orders, days]);

  const alerts = useMemo(() => {
    const pendingVendors = vendors.filter((v) => (v.status || 'pending') === 'pending').length;
    const outOfStock = products.filter((p) => productStock(p) <= 0).length;
    const lowStock = products.filter((p) => { const s = productStock(p); return s > 0 && s <= LOW_STOCK; }).length;
    const failedRefunds = orders.filter((o) => String(o.refundStatus || '').toUpperCase() === 'FAILED').length;
    const late = orders.filter((o) => o.status === 'Approved' && Date.now() - orderTime(o) > 7 * DAY_MS).length;
    return [
      { key: 'pay', n: attention.length, icon: CreditCard, text: 'payment issues need action', tone: 'red', go: null },
      { key: 'ref', n: failedRefunds, icon: AlertTriangle, text: 'cancelled orders with a failed refund', tone: 'red', go: 'all-orders' as NavTarget },
      { key: 'ven', n: pendingVendors, icon: Store, text: 'sellers waiting for approval', tone: 'amber', go: 'vendors' as NavTarget },
      { key: 'oos', n: outOfStock, icon: PackageX, text: 'products out of stock', tone: 'amber', go: 'inventory' as NavTarget },
      { key: 'low', n: lowStock, icon: PackageMinus, text: `products with ${LOW_STOCK} or fewer left`, tone: 'amber', go: 'inventory' as NavTarget },
      { key: 'late', n: late, icon: Truck, text: 'orders undelivered after 7 days', tone: 'amber', go: 'all-orders' as NavTarget },
    ].filter((a) => a.n > 0);
  }, [vendors, products, orders, attention]);

  const statusSplit = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const o of stats.curr) counts[o.status] = (counts[o.status] || 0) + 1;
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return { counts, total };
  }, [stats.curr]);

  const topProducts = useMemo(() => {
    const map = new Map<string, { title: string; image?: string; qty: number; revenue: number }>();
    for (const o of stats.curr) {
      if (!isSale(o) || !Array.isArray(o.items)) continue;
      for (const it of o.items) {
        const key = it.productId + (it.variantId || '');
        const e = map.get(key) || { title: it.variantLabel ? `${it.title} (${it.variantLabel})` : it.title, image: it.image, qty: 0, revenue: 0 };
        e.qty += Number(it.qty) || 0;
        e.revenue += Number(it.subtotal) || (Number(it.price) || 0) * (Number(it.qty) || 0);
        map.set(key, e);
      }
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }, [stats.curr]);

  const recent = useMemo(() => [...orders].sort((a, b) => orderTime(b) - orderTime(a)).slice(0, 6), [orders]);

  if (isFetching && orders.length === 0) {
    return (
      <div className="space-y-6">
        <StatGridSkeleton count={4} />
        <div className="bg-white rounded-2xl border border-line p-5 space-y-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-36 rounded" />
            <Skeleton className="h-6 w-24 rounded" />
          </div>
          <Skeleton className="h-[220px] w-full rounded-xl" />
        </div>
      </div>
    );
  }

  const topMax = Math.max(1, ...topProducts.map((p) => p.revenue));

  return (
    <div className="space-y-6">
      {/* Filters — one row above everything they affect */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="inline-flex p-1 rounded-xl bg-white border border-line">
          {RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={`h-8 px-3.5 rounded-lg text-[13px] font-medium transition-colors ${range === r.key ? 'bg-ink text-white' : 'text-gray-600 hover:text-ink'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <button onClick={onRefresh} className="pressable ml-auto h-9 px-3.5 rounded-xl border border-line bg-white text-[13px] font-medium text-ink hover:bg-gray-50 inline-flex items-center gap-1.5">
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <Kpi label="Revenue" value={inr(stats.revenue.value)} delta={stats.revenue.delta} icon={IndianRupee} />
        <Kpi label="Orders" value={stats.orders.value.toLocaleString('en-IN')} delta={stats.orders.delta} icon={ShoppingBag} />
        <Kpi label="Avg. order value" value={inr(stats.aov.value)} delta={stats.aov.delta} icon={Receipt} />
        <Kpi label="Customers who ordered" value={stats.customers.value.toLocaleString('en-IN')} delta={stats.customers.delta} icon={Users} />
      </div>

      {/* Needs attention */}
      <div className="bg-white rounded-2xl border border-line">
        <div className="px-5 py-4 border-b border-line flex items-center gap-2">
          <h3 className="text-[15px] font-semibold text-ink">Needs attention</h3>
          {alerts.length > 0 && <span className="text-[12px] font-semibold text-amber-800 bg-amber-100 rounded-full px-2 py-0.5">{alerts.length}</span>}
        </div>
        {alerts.length === 0 ? (
          <div className="px-5 py-6 flex items-center gap-2.5 text-[14px] text-emerald-700">
            <CheckCircle2 className="w-5 h-5" /> All clear — nothing needs your attention right now.
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {alerts.map((a) => {
              const Icon = a.icon;
              const row = (
                <>
                  <span className={`w-9 h-9 rounded-xl grid place-items-center shrink-0 ${a.tone === 'red' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'}`}>
                    <Icon className="w-[18px] h-[18px]" />
                  </span>
                  <span className="flex-1 text-[14px] text-ink"><b className="font-semibold tabular-nums">{a.n}</b> {a.text}</span>
                  {a.go && <ChevronRight className="w-4 h-4 text-gray-400" />}
                </>
              );
              return (
                <li key={a.key}>
                  {a.go ? (
                    <button onClick={() => onNavigate(a.go!)} className="w-full flex items-center gap-3 px-5 py-3 text-left hover:bg-gray-50 transition-colors">{row}</button>
                  ) : (
                    <div className="flex items-center gap-3 px-5 py-3">{row}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <PaymentIssues items={attention} onDone={onRefresh} />

      {/* Chart + status split */}
      <div className="grid grid-cols-1 2xl:grid-cols-3 gap-6">
        <div className="2xl:col-span-2">
          <RevenueChart orders={orders} days={days ?? 90} />
        </div>
        <div className="bg-white rounded-2xl border border-line p-5">
          <h3 className="text-[15px] font-semibold text-ink">Order status</h3>
          <p className="text-[12.5px] text-text-muted mb-4">{statusSplit.total} orders in period</p>
          {statusSplit.total === 0 ? (
            <p className="text-[13px] text-text-muted py-6 text-center">No orders in this period.</p>
          ) : (
            <>
              <div className="flex h-3 rounded-full overflow-hidden gap-[2px] bg-white">
                {Object.entries(statusSplit.counts).map(([s, n]) => (
                  <div key={s} style={{ width: `${(n / statusSplit.total) * 100}%`, background: STATUS_META[s]?.color || '#d1d5db' }} title={`${s}: ${n}`} />
                ))}
              </div>
              <ul className="mt-4 space-y-2.5">
                {Object.entries(statusSplit.counts).map(([s, n]) => (
                  <li key={s} className="flex items-center gap-2.5 text-[13.5px]">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: STATUS_META[s]?.color || '#d1d5db' }} />
                    <span className="text-ink flex-1">{STATUS_META[s]?.label || s}</span>
                    <span className="text-ink font-medium tabular-nums">{n}</span>
                    <span className="text-text-muted tabular-nums w-11 text-right">{Math.round((n / statusSplit.total) * 100)}%</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      {/* Recent orders + top products */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-line overflow-hidden">
          <div className="px-5 py-4 border-b border-line flex items-center">
            <h3 className="text-[15px] font-semibold text-ink">Recent orders</h3>
            <button onClick={() => onNavigate('all-orders')} className="ml-auto text-[13px] font-medium text-gray-600 hover:text-ink inline-flex items-center gap-0.5">
              View all <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {recent.length === 0 ? (
            <p className="text-[13px] text-text-muted py-8 text-center">No orders yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {recent.map((o) => (
                <li key={o.id}>
                  <button
                    onClick={() => router.push(`/admin?tab=all-orders&orderId=${encodeURIComponent(o.id)}`)}
                    className="w-full flex items-center gap-3 px-5 py-3 text-left hover:bg-gray-50 transition-colors"
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: STATUS_META[o.status]?.color || '#d1d5db' }} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-medium text-ink font-mono">{o.orderId}</span>
                      <span className="block text-[12px] text-text-muted truncate">{o.shippingDetails?.fullName || o.customerEmail}</span>
                    </span>
                    <span className="text-right shrink-0">
                      <span className="block text-[13.5px] font-semibold text-ink tabular-nums">{inr(o.totalAmount)}</span>
                      <span className="block text-[12px] text-text-muted">{relTime(o.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-line overflow-hidden">
          <div className="px-5 py-4 border-b border-line">
            <h3 className="text-[15px] font-semibold text-ink">Top products</h3>
            <p className="text-[12.5px] text-text-muted">By revenue in the selected period</p>
          </div>
          {topProducts.length === 0 ? (
            <p className="text-[13px] text-text-muted py-8 text-center">No sales in this period.</p>
          ) : (
            <ul className="divide-y divide-line">
              {topProducts.map((p, i) => (
                <li key={i} className="flex items-center gap-3 px-5 py-3">
                  <img src={p.image || 'https://via.placeholder.com/40'} alt="" className="w-10 h-10 rounded-lg object-contain bg-gray-50 border border-line p-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] text-ink truncate">{p.title}</div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                      <div className="h-full rounded-full bg-ink" style={{ width: `${(p.revenue / topMax) * 100}%` }} />
                    </div>
                  </div>
                  <div className="text-right shrink-0 w-24">
                    <div className="text-[13.5px] font-semibold text-ink tabular-nums">{inr(p.revenue)}</div>
                    <div className="text-[12px] text-text-muted">{p.qty} sold</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <p className="text-[12px] text-text-muted">Last order {recent[0] ? `${shortDate(recent[0].createdAt)} (${relTime(recent[0].createdAt)})` : '—'} · Low stock means {LOW_STOCK} or fewer units.</p>
    </div>
  );
}
