'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { CheckCircle, XCircle, Eye, Building2, Users, ChevronRight, Search } from 'lucide-react';
import PaginationBar from '@/components/PaginationBar';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import { usePagination } from '@/hooks/usePagination';
import ConfirmActionModal from '@/components/ConfirmActionModal';
import VendorDetailDrawer from '@/components/VendorDetailDrawer';
import { Skeleton } from '@/components/Skeleton';

interface VendorsTabProps {
  vendors: any[];
  isFetching: boolean;
  fetchError: boolean;
  onApprove: (uid: string) => void;
  onReject: (uid: string) => void;
  onViewProducts: (uid: string, name: string) => void;
}

const inr = (n: number | null | undefined) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(n) || 0);

function SkeletonRow() {
  return (
    <tr className="border-b border-gray-50">
      <td className="py-4 px-5">
        <div className="flex items-center gap-3">
          <Skeleton className="w-9 h-9 rounded-xl shrink-0" />
          <Skeleton className="h-4 w-36 rounded" />
        </div>
      </td>
      <td className="py-4 px-5"><Skeleton className="h-4 w-48 rounded" /></td>
      <td className="py-4 px-5"><Skeleton className="h-4 w-24 ml-auto rounded" /></td>
      <td className="py-4 px-5"><Skeleton className="h-6 w-20 rounded-full" /></td>
      <td className="py-4 px-5"><Skeleton className="h-4 w-28 ml-auto rounded" /></td>
    </tr>
  );
}

export default function VendorsTab({ vendors, isFetching, fetchError, onApprove, onReject, onViewProducts }: VendorsTabProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [selectedVendorUid, setSelectedVendorUid] = useState<string | null>(null);
  const selectedVendor = useMemo(
    () => (selectedVendorUid ? vendors.find((v) => v.uid === selectedVendorUid) || null : null),
    [vendors, selectedVendorUid]
  );
  const [confirmAction, setConfirmAction] = useState<{
    type: 'approve' | 'reject';
    uid: string;
    storeName: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vendors.filter((v) => {
      const st = (v.status || 'pending').toLowerCase();
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (!q) return true;
      const hay = `${v.storeName || ''} ${v.displayName || ''} ${v.email || ''} ${v.gstNumber || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [vendors, query, statusFilter]);

  const { page, setPage, totalPages, slice, total } = usePagination(filtered, 10);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm">
      {/* Table header bar */}
      <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-gray-50 to-white">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-800">All Sellers</h3>
            <p className="text-xs text-gray-400">
              {total} {statusFilter === 'all' ? 'registered' : statusFilter} · Click a seller for transactions, ledger &amp; payouts
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-gray-100 text-xs font-medium">
            {(['all', 'pending', 'approved', 'rejected'] as const).map((s) => (
              <button
                key={s}
                onClick={() => { setStatusFilter(s); setPage(1); }}
                className={`px-2.5 h-7 rounded-md capitalize transition-colors ${
                  statusFilter === s ? 'bg-white text-ink shadow-sm font-semibold' : 'text-gray-600 hover:text-ink'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(1); }}
              placeholder="Search seller, email, GST..."
              className="h-8 pl-8 pr-3 text-xs border border-line rounded-lg bg-white w-52 focus:border-gold-primary"
            />
          </div>
        </div>
      </div>

      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50/60">
            <th className="py-3 px-5 font-semibold text-gray-500 text-xs uppercase tracking-wider">Vendor</th>
            <th className="py-3 px-5 font-semibold text-gray-500 text-xs uppercase tracking-wider">Email</th>
            <th className="py-3 px-5 font-semibold text-gray-500 text-xs uppercase tracking-wider text-right">Due / Transactions</th>
            <th className="py-3 px-5 font-semibold text-gray-500 text-xs uppercase tracking-wider">Status</th>
            <th className="py-3 px-5 font-semibold text-gray-500 text-xs uppercase tracking-wider text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {isFetching ? (
            Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
          ) : fetchError ? (
            <tr><td colSpan={5}><ErrorState message="Failed to load vendors." /></td></tr>
          ) : filtered.length === 0 ? (
            <tr><td colSpan={5}><EmptyState message={query || statusFilter !== 'all' ? 'No matching sellers.' : 'No vendors registered yet.'} /></td></tr>
          ) : (
            slice.map((v) => (
              <tr
                key={v.uid}
                onClick={() => setSelectedVendorUid(v.uid)}
                className="border-b border-gray-50 hover:bg-blue-50/30 transition-colors group cursor-pointer"
              >
                <td className="py-4 px-5">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500/20 to-indigo-500/10 flex items-center justify-center flex-shrink-0">
                      <Building2 className="w-4 h-4 text-blue-600" />
                    </div>
                    <div>
                      <span className="font-semibold text-gray-800 text-sm group-hover:text-blue-700 transition-colors">
                        {v.storeName || v.displayName || 'N/A'}
                      </span>
                      {v.commissionBps != null && (
                        <div className="text-[11px] text-gray-400">Commission: {v.commissionBps / 100}%</div>
                      )}
                    </div>
                  </div>
                </td>
                <td className="py-4 px-5 text-gray-500 text-sm">{v.email}</td>
                <td className="py-4 px-5 text-right tabular-nums">
                  <div className={`text-sm font-bold ${(v.dueAmount || 0) > 0 ? 'text-emerald-700' : 'text-ink'}`}>
                    Due: {inr(v.dueAmount)}
                  </div>
                  <div className="text-[11px] text-gray-400">
                    Txns: {inr(v.totalTransactionAmount)}
                    {(v.pendingAmount || 0) > 0 ? ` · Pending ${inr(v.pendingAmount)}` : ''}
                  </div>
                </td>
                <td className="py-4 px-5">
                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${
                    v.status === 'approved' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                    v.status === 'rejected' ? 'bg-red-50 text-red-700 border-red-200' :
                    'bg-amber-50 text-amber-700 border-amber-200'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${v.status === 'approved' ? 'bg-emerald-500' : v.status === 'rejected' ? 'bg-red-500' : 'bg-amber-500'}`} />
                    {v.status || 'pending'}
                  </span>
                </td>
                <td className="py-4 px-5" onClick={(e) => e.stopPropagation()}>
                  <div className="flex gap-1.5 justify-end items-center">
                    <button
                      onClick={() => onViewProducts(v.uid, v.storeName || v.displayName || v.email)}
                      className="p-2 text-blue-500 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
                      title="View Products"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    {v.status !== 'approved' && (
                      <button
                        onClick={() => setConfirmAction({ type: 'approve', uid: v.uid, storeName: v.storeName || v.displayName || v.email })}
                        className="p-2 text-emerald-600 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
                        title="Approve"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {v.status !== 'rejected' && (
                      <button
                        onClick={() => setConfirmAction({ type: 'reject', uid: v.uid, storeName: v.storeName || v.displayName || v.email })}
                        className="p-2 text-red-500 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
                        title="Reject"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => setSelectedVendorUid(v.uid)}
                      className="p-2 text-gray-400 group-hover:text-ink rounded-lg transition-colors cursor-pointer"
                      title="Open Vendor Details & Transactions"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <PaginationBar page={page} totalPages={totalPages} total={total} pageSize={10} setPage={setPage} />

      {confirmAction && confirmAction.type === 'approve' && (
        <ConfirmActionModal
          title="Approve Vendor?"
          description={`Vendor: ${confirmAction.storeName}`}
          warningText="This will approve the vendor to start selling on MedoxAtoZ."
          warningPoints={[
            'The vendor will be authorized to access the vendor portal',
            'They will be able to add and edit their products in the store',
          ]}
          confirmWord="CONFIRM"
          actionButtonLabel="Approve Vendor"
          actionButtonLabelAnyway="Approve Anyway"
          onConfirm={() => {
            onApprove(confirmAction.uid);
            setConfirmAction(null);
          }}
          onCancel={() => setConfirmAction(null)}
          variant="success"
        />
      )}

      {confirmAction && confirmAction.type === 'reject' && (
        <ConfirmActionModal
          title="Reject Vendor?"
          description={`Vendor: ${confirmAction.storeName}`}
          warningText="Rejecting this vendor will restrict their store access."
          warningPoints={[
            'Their products will be hidden from the catalog',
            'They will see their application as rejected in their dashboard',
          ]}
          confirmWord="CONFIRM"
          actionButtonLabel="Reject Vendor"
          actionButtonLabelAnyway="Reject Anyway"
          onConfirm={() => {
            onReject(confirmAction.uid);
            setConfirmAction(null);
          }}
          onCancel={() => setConfirmAction(null)}
          variant="danger"
        />
      )}

      <AnimatePresence>
        {selectedVendor && (
          <VendorDetailDrawer
            vendor={selectedVendor}
            onClose={() => setSelectedVendorUid(null)}
            onApprove={onApprove}
            onReject={onReject}
            onViewProducts={(uid, name) => {
              setSelectedVendorUid(null);
              onViewProducts(uid, name);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
