'use client';

import { useState, useEffect, useRef } from 'react';
import { ShoppingBag, ExternalLink, Search, Download } from 'lucide-react';
import { inr, RANGES, RangeKey, inRange, downloadCsv, shortDate } from './adminUtils';
import PaginationBar from '@/components/PaginationBar';
import OrderDetailModal from '@/components/OrderDetailModal';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import { usePagination } from '@/hooks/usePagination';
import api from '@/lib/api';

interface OrdersTabProps {
  orders: any[];
  isFetching: boolean;
  fetchError: boolean;
  viewerUid: string;
  viewerRole: string;
  filter?: (o: any) => boolean;
  showVendorCol?: boolean;
  onRefresh: () => void;
  emptyMessage?: string;
  headerBg?: string;
  title?: string;
  icon?: React.ReactNode;
  // Auto-opens this order's detail modal once it shows up in `orders` --
  // used for deep links (e.g. from a Shiprocket order's comment field)
  // pointing straight at one order.
  focusOrderId?: string;
}

const STATUS_STYLES: Record<string, string> = {
  Pending:   'bg-blue-50 text-blue-600 border-blue-200',
  Approved:  'bg-emerald-50 text-emerald-600 border-emerald-200',
  Rejected:  'bg-red-50 text-red-500 border-red-200', // historical only -- no longer a reachable status
  Delivered: 'bg-purple-50 text-purple-600 border-purple-200',
  'Cancellation Requested': 'bg-orange-50 text-orange-600 border-orange-200',
  Cancelled: 'bg-gray-100 text-gray-500 border-gray-300',
};

const STATUS_DOT: Record<string, string> = {
  Pending:   'bg-blue-400',
  Approved:  'bg-emerald-500',
  Rejected:  'bg-red-400',
  Delivered: 'bg-purple-500',
  'Cancellation Requested': 'bg-orange-400',
  Cancelled: 'bg-gray-400',
};

function SkeletonRow({ cols }: { cols: number }) {
  return (
    <tr className="border-b border-gray-50">
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="py-4 px-5">
          <div className="h-4 bg-gray-100 rounded animate-pulse" style={{ width: `${60 + (i % 3) * 20}%` }} />
        </td>
      ))}
    </tr>
  );
}

export default function OrdersTab({
  orders, isFetching, fetchError, viewerUid, viewerRole,
  filter, showVendorCol = false, onRefresh,
  emptyMessage = 'No orders found.',
  headerBg = 'from-gray-50 to-white',
  title = 'Orders',
  icon,
  focusOrderId,
}: OrdersTabProps) {
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [range, setRange] = useState<RangeKey>('all');
  const [vendorNames, setVendorNames] = useState<Record<string, string>>({});

  // Auto-open the deep-linked order the first time it appears in `orders`.
  // Keyed on focusOrderId so it only fires once per link, not every time
  // `orders` re-fetches (e.g. after the user closes the modal).
  const focusedIdRef = useRef('');
  useEffect(() => {
    if (!focusOrderId || focusedIdRef.current === focusOrderId) return;
    const match = orders.find(o => o.id === focusOrderId || o.orderId === focusOrderId);
    if (match) {
      focusedIdRef.current = focusOrderId;
      setSelectedOrder(match);
    }
  }, [focusOrderId, orders]);

  // Vendor column shows store names, never a raw Firebase uid -- fetch the
  // admin's vendor list once (only when this column is actually shown) and
  // build a uid -> storeName lookup.
  useEffect(() => {
    if (!showVendorCol) return;
    api.get('/vendors')
      .then(res => {
        const map: Record<string, string> = {};
        (res.data || []).forEach((v: any) => { if (v.uid) map[v.uid] = v.storeName || 'Vendor'; });
        setVendorNames(map);
      })
      .catch(() => {});
  }, [showVendorCol]);

  const baseOrders = filter ? orders.filter(filter) : orders;
  const rangedOrders = inRange(baseOrders, RANGES.find(r => r.key === range)!.days);
  const statusCounts = rangedOrders.reduce((acc: Record<string, number>, o) => { acc[o.status] = (acc[o.status] || 0) + 1; return acc; }, {});
  const filteredOrders = statusFilter === 'all' ? rangedOrders : rangedOrders.filter(o => o.status === statusFilter);
  const q = searchQuery.trim().toLowerCase();
  const displayOrders = (q
    ? filteredOrders.filter(o =>
        [o.orderId, o.awbCode, o.trackingId, o.customerEmail, o.shippingDetails?.fullName, o.shippingDetails?.phone, o.shippingDetails?.city, o.shiprocketOrderId != null ? String(o.shiprocketOrderId) : '']
          .some(v => typeof v === 'string' && v.toLowerCase().includes(q))
        || (Array.isArray(o.items) && o.items.some((item: any) => [item.productId, item.title].some((v: any) => String(v || '').toLowerCase().includes(q))))
      )
    : filteredOrders
  ).slice().sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  const displayTotal = displayOrders.filter(o => o.status !== 'Cancelled').reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
  const statusKeys = Object.keys(statusCounts).sort();

  const exportCsv = () => downloadCsv(
    `medoxatoz-orders-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Order ID', 'Date', 'Status', 'Customer', 'Email', 'Phone', 'City', 'State', 'Pincode', 'Items', 'Subtotal', 'Discount', 'Coupon', 'Total (INR)', 'Payment', 'Refund status', 'AWB'],
    displayOrders.map(o => [
      o.orderId, (o.createdAt || '').slice(0, 10), o.status, o.shippingDetails?.fullName || '', o.customerEmail || '',
      o.shippingDetails?.phone || '', o.shippingDetails?.city || '', o.shippingDetails?.state || '', o.shippingDetails?.pincode || '',
      Array.isArray(o.items) ? o.items.map((i: any) => `${i.title}${i.variantLabel ? ` (${i.variantLabel})` : ''} x${i.qty}`).join('; ') : '',
      o.subtotal ?? '', o.discountAmount ?? '', o.couponCode || '', o.totalAmount, o.paymentMethod || '', o.refundStatus || '', o.awbCode || '',
    ]),
  );
  const { page, setPage, totalPages, slice, total } = usePagination(displayOrders, 10);
  const cols = showVendorCol ? 7 : 6;

  return (
    <>
      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm">
        {/* Header */}
        <div className={`px-5 py-4 border-b border-gray-100 flex items-center gap-3 flex-wrap bg-gradient-to-r ${headerBg}`}>
          {icon && (
            <div className="w-8 h-8 rounded-lg bg-white/80 border border-gray-100 flex items-center justify-center shadow-sm">
              {icon}
            </div>
          )}
          <div className="flex-1 min-w-[140px]">
            <h3 className="text-sm font-bold text-gray-800">{title}</h3>
            <p className="text-xs text-gray-400">{total} orders · {inr(displayTotal)}</p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Order ID, customer, phone, city, AWB, product…"
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs outline-none focus:border-gold-primary transition-colors"
            />
          </div>
        </div>

        {/* Filters */}
        <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-2 flex-wrap">
          {['all', ...statusKeys].map(s => {
            const active = statusFilter === s;
            const n = s === 'all' ? rangedOrders.length : statusCounts[s];
            const label = s === 'all' ? 'All' : s === 'Approved' ? 'To deliver' : s;
            return (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`h-8 px-3 rounded-full text-[12.5px] font-medium border transition-colors ${active ? 'bg-ink text-white border-ink' : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'}`}
              >
                {label} <span className={active ? 'text-white/60' : 'text-gray-400'}>{n}</span>
              </button>
            );
          })}
          <div className="ml-auto flex items-center gap-2">
            <select
              value={range}
              onChange={e => setRange(e.target.value as RangeKey)}
              className="h-8 px-2.5 rounded-lg border border-gray-200 text-[12.5px] bg-white outline-none focus:border-ink"
              aria-label="Date range"
            >
              {RANGES.map(r => <option key={r.key} value={r.key}>{r.key === 'all' ? 'All time' : `Last ${r.label}`}</option>)}
            </select>
            <button
              onClick={exportCsv}
              disabled={displayOrders.length === 0}
              className="pressable h-8 px-3 rounded-lg border border-gray-200 bg-white text-[12.5px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
        </div>

        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50/60">
              <th className="py-3 px-5 font-semibold text-gray-400 text-xs uppercase tracking-wider">Order ID</th>
              <th className="py-3 px-5 font-semibold text-gray-400 text-xs uppercase tracking-wider">Date</th>
              <th className="py-3 px-5 font-semibold text-gray-400 text-xs uppercase tracking-wider">Customer</th>
              {showVendorCol && <th className="py-3 px-5 font-semibold text-gray-400 text-xs uppercase tracking-wider">Vendor</th>}
              <th className="py-3 px-5 font-semibold text-gray-400 text-xs uppercase tracking-wider">Amount</th>
              <th className="py-3 px-5 font-semibold text-gray-400 text-xs uppercase tracking-wider">Status</th>
              <th className="py-3 px-5 font-semibold text-gray-400 text-xs uppercase tracking-wider text-right">View</th>
            </tr>
          </thead>
          <tbody>
            {isFetching ? (
              Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} cols={cols} />)
            ) : fetchError ? (
              <tr><td colSpan={cols}><ErrorState message="Failed to load orders." /></td></tr>
            ) : displayOrders.length === 0 ? (
              <tr><td colSpan={cols}><EmptyState message={emptyMessage} /></td></tr>
            ) : (
              slice.map(o => (
                <tr
                  key={o.id}
                  onClick={() => setSelectedOrder(o)}
                  className="border-b border-gray-50 hover:bg-indigo-50/20 transition-colors cursor-pointer group"
                >
                  <td className="py-4 px-5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">
                        <ShoppingBag className="w-3.5 h-3.5 text-gray-500" />
                      </div>
                      <span className="font-bold text-gray-800 text-xs font-mono">{o.orderId}</span>
                    </div>
                  </td>
                  <td className="py-4 px-5 text-gray-500 text-xs whitespace-nowrap">{shortDate(o.createdAt)}</td>
                  <td className="py-4 px-5 text-xs max-w-[200px]">
                    <div className="text-gray-800 font-medium truncate">{o.shippingDetails?.fullName || '—'}</div>
                    <div className="text-gray-400 truncate">{o.shippingDetails?.city ? `${o.shippingDetails.city} · ` : ''}{o.customerEmail}</div>
                  </td>
                  {showVendorCol && (
                    <td className="py-4 px-5">
                      <span className="px-2 py-1 bg-gray-100 rounded-lg text-xs font-mono text-gray-500">
                        {o.sellerIsAdmin || !o.vendorId || o.vendorId === 'admin' || (o.sellerIsAdmin === undefined && o.vendorId === viewerUid)
                          ? 'Admin'
                          : (vendorNames[o.vendorId] || 'Vendor')}
                      </span>
                    </td>
                  )}
                  <td className="py-4 px-5 font-bold text-gray-900">₹{Number(o.totalAmount).toLocaleString('en-IN')}</td>
                  <td className="py-4 px-5">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${STATUS_STYLES[o.status] || 'bg-gray-50 text-gray-500 border-gray-200'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT[o.status] || 'bg-gray-400'}`} />
                      {o.status}
                    </span>
                  </td>
                  <td className="py-4 px-5 text-right">
                    <span className="inline-flex items-center gap-1 text-xs text-indigo-400 font-semibold opacity-0 group-hover:opacity-100 transition-opacity">
                      <ExternalLink className="w-3 h-3" /> Open
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <PaginationBar page={page} totalPages={totalPages} total={total} pageSize={10} setPage={setPage} />
      </div>

      {selectedOrder && (
        <OrderDetailModal
          order={selectedOrder}
          viewerUid={viewerUid}
          viewerRole={viewerRole}
          onClose={() => setSelectedOrder(null)}
          onStatusChange={() => { setSelectedOrder(null); onRefresh(); }}
        />
      )}
    </>
  );
}
