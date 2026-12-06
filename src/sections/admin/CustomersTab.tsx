'use client';

import { useMemo, useState } from 'react';
import { Search, Download, Users } from 'lucide-react';
import PaginationBar from '@/components/PaginationBar';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import { usePagination } from '@/hooks/usePagination';
import { displayContact } from '@/lib/format';
import { inr, isSale, orderTime, shortDate, relTime, downloadCsv } from './adminUtils';

interface CustomersTabProps {
  users: any[];
  orders: any[];
  isFetching: boolean;
  fetchError: boolean;
}

type SortKey = 'spent' | 'orders' | 'recent' | 'joined';

export default function CustomersTab({ users, orders, isFetching, fetchError }: CustomersTabProps) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortKey>('spent');

  const rows = useMemo(() => {
    const stats = new Map<string, { orders: number; spent: number; last: number; city?: string }>();
    for (const o of orders) {
      if (!isSale(o)) continue;
      const s = stats.get(o.customerId) || { orders: 0, spent: 0, last: 0 };
      s.orders += 1;
      s.spent += Number(o.totalAmount) || 0;
      const t = orderTime(o);
      if (t > s.last) { s.last = t; s.city = o.shippingDetails?.city; }
      stats.set(o.customerId, s);
    }
    return users
      .filter((u) => u.role !== 'admin')
      .map((u) => {
        const s = stats.get(u.uid) || { orders: 0, spent: 0, last: 0 };
        return {
          uid: u.uid,
          name: u.name || '—',
          contact: displayContact(u.email) || u.phone || '—',
          phone: u.phone || '',
          joined: u.createdAt as string | undefined,
          addresses: Array.isArray(u.addresses) ? u.addresses.length : 0,
          ...s,
        };
      });
  }, [users, orders]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = term
      ? rows.filter((r) => [r.name, r.contact, r.phone, r.city].some((v) => String(v || '').toLowerCase().includes(term)))
      : rows;
    const by: Record<SortKey, (a: any, b: any) => number> = {
      spent: (a, b) => b.spent - a.spent,
      orders: (a, b) => b.orders - a.orders,
      recent: (a, b) => b.last - a.last,
      joined: (a, b) => new Date(b.joined || 0).getTime() - new Date(a.joined || 0).getTime(),
    };
    return [...list].sort(by[sort]);
  }, [rows, q, sort]);

  const { page, setPage, totalPages, slice, total } = usePagination(filtered, 15);
  const buyers = rows.filter((r) => r.orders > 0).length;
  const repeat = rows.filter((r) => r.orders > 1).length;
  const lifetime = rows.reduce((s, r) => s + r.spent, 0);

  const exportCsv = () =>
    downloadCsv(
      `medoxatoz-customers-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Name', 'Email / phone', 'Phone', 'Orders', 'Total spent (INR)', 'Last order', 'Last city', 'Joined'],
      filtered.map((r) => [r.name, r.contact, r.phone, r.orders, r.spent.toFixed(2), r.last ? new Date(r.last).toISOString().slice(0, 10) : '', r.city || '', r.joined ? r.joined.slice(0, 10) : '']),
    );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { l: 'Registered customers', v: rows.length.toLocaleString('en-IN') },
          { l: 'Have ordered', v: buyers.toLocaleString('en-IN') },
          { l: 'Repeat customers', v: `${repeat.toLocaleString('en-IN')}${buyers ? ` · ${Math.round((repeat / buyers) * 100)}%` : ''}` },
          { l: 'Lifetime revenue', v: inr(lifetime) },
        ].map((k) => (
          <div key={k.l} className="bg-white rounded-2xl border border-line p-4">
            <div className="text-[12.5px] text-text-muted">{k.l}</div>
            <div className="text-[20px] font-semibold text-ink tabular-nums mt-1">{isFetching ? '…' : k.v}</div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-line overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex items-center gap-3 flex-wrap">
          <Users className="w-4 h-4 text-gray-500" />
          <h3 className="text-[15px] font-semibold text-ink">Customers</h3>
          <span className="text-[12.5px] text-text-muted">{total} shown</span>
          <div className="ml-auto flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search name, email, phone, city"
                className="h-9 w-64 pl-8 pr-3 rounded-lg border border-line text-[13px] outline-none focus:border-ink"
              />
            </div>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              className="h-9 px-3 rounded-lg border border-line text-[13px] bg-white outline-none focus:border-ink"
            >
              <option value="spent">Sort: Total spent</option>
              <option value="orders">Sort: Most orders</option>
              <option value="recent">Sort: Recent order</option>
              <option value="joined">Sort: Newest customer</option>
            </select>
            <button onClick={exportCsv} disabled={filtered.length === 0} className="pressable h-9 px-3 rounded-lg border border-line bg-white text-[13px] font-medium hover:bg-gray-50 disabled:opacity-50 inline-flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[12px] text-text-muted border-b border-line bg-gray-50/60">
              <th className="py-2.5 px-5 font-medium">Customer</th>
              <th className="py-2.5 px-5 font-medium text-right">Orders</th>
              <th className="py-2.5 px-5 font-medium text-right">Total spent</th>
              <th className="py-2.5 px-5 font-medium">Last order</th>
              <th className="py-2.5 px-5 font-medium">City</th>
              <th className="py-2.5 px-5 font-medium">Joined</th>
            </tr>
          </thead>
          <tbody>
            {isFetching ? (
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={i} className="border-b border-line"><td colSpan={6} className="py-4 px-5"><div className="h-4 bg-gray-100 rounded animate-pulse w-2/3" /></td></tr>
              ))
            ) : fetchError ? (
              <tr><td colSpan={6}><ErrorState message="Failed to load customers." /></td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={6}><EmptyState message="No customers found." /></td></tr>
            ) : (
              slice.map((r) => (
                <tr key={r.uid} className="border-b border-line last:border-0 hover:bg-gray-50/70">
                  <td className="py-3 px-5">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-gold-light text-gold-ink grid place-items-center text-[13px] font-semibold shrink-0">
                        {(r.name !== '—' ? r.name : r.contact).charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-medium text-ink truncate">{r.name}</span>
                        <span className="block text-[12px] text-text-muted truncate max-w-[240px]">{r.contact}</span>
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-5 text-right tabular-nums">{r.orders}</td>
                  <td className="py-3 px-5 text-right tabular-nums font-medium text-ink">{r.spent ? inr(r.spent) : '—'}</td>
                  <td className="py-3 px-5 text-[13px] text-gray-600">{r.last ? relTime(new Date(r.last).toISOString()) : 'Never'}</td>
                  <td className="py-3 px-5 text-[13px] text-gray-600">{r.city || '—'}</td>
                  <td className="py-3 px-5 text-[13px] text-gray-600">{shortDate(r.joined)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <PaginationBar page={page} totalPages={totalPages} total={total} pageSize={15} setPage={setPage} />
      </div>
    </div>
  );
}
