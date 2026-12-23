'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Building2, Mail, Phone, FileText, MapPin, Calendar, Shield, ShieldCheck, ShieldAlert,
  Wallet, Clock, Lock, CheckCircle2, ArrowUpRight, ArrowDownLeft, Download, Eye,
  CheckCircle, XCircle, Loader2, Percent, Truck, Receipt,
} from 'lucide-react';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { formatAddress } from '@/lib/format';
import { DetailDrawerSkeleton } from '@/components/Skeleton';
import { MEDOX_EASE, MotionTabPanel } from '@/components/MotionPrimitives';
import ConfirmActionModal from '@/components/ConfirmActionModal';

interface VendorDetailDrawerProps {
  vendor: any;
  onClose: () => void;
  onApprove: (uid: string) => void;
  onReject: (uid: string) => void;
  onViewProducts: (uid: string, name: string) => void;
}

type InnerTab = 'transactions' | 'ledger' | 'profile';

const asText = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';

const inr = (n: number | null | undefined) =>
  n == null
    ? '—'
    : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n);

const statusStyle = (status?: string) => {
  switch (status?.toLowerCase()) {
    case 'approved':
      return { bg: 'bg-emerald-50 text-emerald-700 border-emerald-200', Icon: ShieldCheck };
    case 'rejected':
      return { bg: 'bg-red-50 text-red-700 border-red-200', Icon: ShieldAlert };
    default:
      return { bg: 'bg-amber-50 text-amber-700 border-amber-200', Icon: Shield };
  }
};

export default function VendorDetailDrawer({
  vendor,
  onClose,
  onApprove,
  onReject,
  onViewProducts,
}: VendorDetailDrawerProps) {
  const [innerTab, setInnerTab] = useState<InnerTab>('transactions');
  const [loading, setLoading] = useState(true);
  const [balances, setBalances] = useState<{
    pending: number;
    available: number;
    reserved: number;
    settled: number;
  } | null>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [commissionBps, setCommissionBps] = useState<number | null>(null);
  const [pickupLoc, setPickupLoc] = useState<string>(vendor?.shiprocketPickupLocation || '');
  const [pickupContact, setPickupContact] = useState<string>(asText(vendor?.storeName) || '');
  const [pickupPhone, setPickupPhone] = useState<string>(asText(vendor?.phone) || '');
  const [pickupAddress, setPickupAddress] = useState<string>(asText(vendor?.address?.street || vendor?.address?.addressLine1 || vendor?.address?.line1) || '');
  const [pickupCity, setPickupCity] = useState<string>(asText(vendor?.address?.city) || '');
  const [pickupState, setPickupState] = useState<string>(asText(vendor?.address?.state) || '');
  const [pickupPincode, setPickupPincode] = useState<string>(asText(vendor?.address?.pincode) || '');

  // Commission & pickup edit state
  const [rateInput, setRateInput] = useState('');
  const [rateReason, setRateReason] = useState('');
  const [savingRate, setSavingRate] = useState(false);
  const [savingPickup, setSavingPickup] = useState(false);

  // Batch settlement creation state
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [creatingBatch, setCreatingBatch] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [payReference, setPayReference] = useState('');
  const [payNote, setPayNote] = useState('');
  const [settlementBusyId, setSettlementBusyId] = useState<string | null>(null);

  // Approve/Reject confirmation
  const [confirmAction, setConfirmAction] = useState<'approve' | 'reject' | null>(null);

  const vendorName = asText(vendor?.storeName) || asText(vendor?.displayName) || asText(vendor?.email) || 'Vendor';
  const uid = vendor?.uid;

  const loadFinancials = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const [balRes, ordRes, setRes, ledRes, histRes, venListRes] = await Promise.all([
        api.get(`/commissions/vendors/${uid}/balances`).then((r) => r.data).catch(() => null),
        api.get('/commissions/orders?limit=200').then((r) => r.data).catch(() => []),
        api.get(`/commissions/settlements?vendorId=${encodeURIComponent(uid)}`).then((r) => r.data).catch(() => []),
        api.get(`/commissions/vendors/${uid}/ledger`).then((r) => r.data).catch(() => []),
        api.get(`/commissions/vendors/${uid}/history`).then((r) => r.data).catch(() => []),
        api.get('/commissions/vendors').then((r) => r.data).catch(() => []),
      ]);
      setBalances(balRes);
      setOrders((Array.isArray(ordRes) ? ordRes : []).filter((o: any) => o.vendorId === uid));
      setSettlements(Array.isArray(setRes) ? setRes : []);
      setLedger(Array.isArray(ledRes) ? ledRes : []);
      setHistory(Array.isArray(histRes) ? histRes : []);

      const vMeta = (Array.isArray(venListRes) ? venListRes : []).find((x: any) => x.uid === uid);
      const bps = vMeta?.commissionBps ?? vendor?.commissionBps ?? null;
      setCommissionBps(bps);
      setRateInput(bps == null ? '' : String(bps / 100));
      setPickupLoc(vMeta?.shiprocketPickupLocation ?? vendor?.shiprocketPickupLocation ?? '');
    } catch {
      toast.error('Failed to load vendor financial details');
    } finally {
      setLoading(false);
    }
  }, [uid, vendor?.commissionBps, vendor?.shiprocketPickupLocation]);

  useEffect(() => {
    loadFinancials();
  }, [loadFinancials]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const eligibleOrders = useMemo(() => orders.filter((o) => o.eligible), [orders]);

  const toggleOrderSelection = (id: string) => {
    setSelectedOrderIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreateSettlement = async () => {
    if (creatingBatch || selectedOrderIds.length === 0) return;
    setCreatingBatch(true);
    try {
      await api.post('/commissions/settlements', {
        vendorId: uid,
        orderIds: selectedOrderIds,
      });
      toast.success('Settlement batch created');
      setSelectedOrderIds([]);
      await loadFinancials();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not create settlement batch');
    } finally {
      setCreatingBatch(false);
    }
  };

  const handleApproveSettlement = async (id: string) => {
    setSettlementBusyId(id);
    try {
      await api.patch(`/commissions/settlements/${id}/approve`);
      toast.success('Settlement approved');
      await loadFinancials();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to approve settlement');
    } finally {
      setSettlementBusyId(null);
    }
  };

  const handlePaySettlement = async (id: string) => {
    const ref = payReference.trim();
    if (!/^[A-Za-z0-9_-]{4,100}$/.test(ref)) {
      toast.error('Enter a valid payout reference (4-100 chars, letters/numbers/-/_)');
      return;
    }
    setSettlementBusyId(id);
    try {
      await api.patch(`/commissions/settlements/${id}/pay`, {
        reference: ref,
        note: payNote.trim() || undefined,
      });
      toast.success('Settlement marked as paid');
      setPayingId(null);
      setPayReference('');
      setPayNote('');
      await loadFinancials();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to mark settlement paid');
    } finally {
      setSettlementBusyId(null);
    }
  };

  const handleReverseSettlement = async (id: string) => {
    setSettlementBusyId(id);
    try {
      await api.patch(`/commissions/settlements/${id}/reverse`, { reason: 'Admin reversal' });
      toast.success('Settlement reversed');
      await loadFinancials();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to reverse settlement');
    } finally {
      setSettlementBusyId(null);
    }
  };

  const handleDownloadStatement = async (id: string) => {
    try {
      const res = await api.get(`/commissions/settlements/${id}/statement?format=csv`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `settlement-${id}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Failed to download statement');
    }
  };

  const handleSaveRate = async () => {
    const bps = rateInput.trim() === '' ? NaN : Math.round(Number(rateInput) * 100);
    if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
      toast.error('Enter a commission rate from 0 to 100%');
      return;
    }
    setSavingRate(true);
    try {
      await api.put(`/commissions/vendors/${uid}`, {
        commissionBps: bps,
        reason: rateReason.trim() || undefined,
      });
      toast.success('Commission rate updated');
      setRateReason('');
      await loadFinancials();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not update commission rate');
    } finally {
      setSavingRate(false);
    }
  };

  const handleSavePickup = async () => {
    if (pickupAddress.trim().length < 5 || pickupCity.trim().length < 2 || pickupState.trim().length < 2 || !/^\d{6}$/.test(pickupPincode.trim())) {
      toast.error('Enter complete pickup street address, city, state, and 6-digit pincode');
      return;
    }
    setSavingPickup(true);
    try {
      const res = await api.put(`/commissions/vendors/${uid}/pickup`, {
        contactName: pickupContact.trim(),
        phone: pickupPhone.trim(),
        address: pickupAddress.trim(),
        city: pickupCity.trim(),
        state: pickupState.trim(),
        pincode: pickupPincode.trim(),
      });
      if (res.data?.shiprocketPickupLocation) setPickupLoc(res.data.shiprocketPickupLocation);
      toast.success('Full pickup location saved');
      await loadFinancials();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Could not save pickup location');
    } finally {
      setSavingPickup(false);
    }
  };

  const st = statusStyle(vendor?.status);
  const StatusIcon = st.Icon;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[3100] bg-black/55 backdrop-blur-sm flex justify-end"
    >
      <motion.aside
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ duration: 0.26, ease: MEDOX_EASE }}
        className="w-full max-w-3xl bg-white h-full shadow-2xl flex flex-col overflow-hidden border-l border-line"
        aria-label={`Vendor details for ${vendorName}`}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-line bg-gray-50/70 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-500/15 to-indigo-500/10 border border-blue-100 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 text-blue-600" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-ink truncate">{vendorName}</h2>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${st.bg}`}>
                  <StatusIcon className="w-3 h-3" />
                  {asText(vendor?.status) || 'pending'}
                </span>
              </div>
              <p className="text-xs text-text-muted truncate">{asText(vendor?.email) || uid}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onViewProducts(uid, vendorName)}
              className="h-8 px-3 rounded-lg border border-line bg-white hover:bg-gray-50 text-xs font-semibold text-ink inline-flex items-center gap-1.5 pressable"
            >
              <Eye className="w-3.5 h-3.5 text-blue-600" /> Products
            </button>
            {vendor?.status !== 'approved' && (
              <button
                onClick={() => setConfirmAction('approve')}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 pressable"
              >
                <CheckCircle className="w-3.5 h-3.5" /> Approve
              </button>
            )}
            {vendor?.status !== 'rejected' && (
              <button
                onClick={() => setConfirmAction('reject')}
                className="h-8 px-3 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center gap-1 pressable"
              >
                <XCircle className="w-3.5 h-3.5" /> Reject
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="Close drawer"
              className="w-8 h-8 rounded-lg grid place-items-center text-gray-400 hover:text-ink hover:bg-gray-100 pressable"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inner Tabs */}
        <div className="px-6 pt-3 border-b border-line bg-white flex items-center gap-2 shrink-0">
          {([
            { id: 'transactions', label: 'Transactions & Settlements', icon: Receipt },
            { id: 'ledger', label: 'Financial Ledger', icon: Wallet },
            { id: 'profile', label: 'Profile & Settings', icon: Percent },
          ] as const).map(({ id, label, icon: Icon }) => {
            const active = innerTab === id;
            return (
              <button
                key={id}
                onClick={() => setInnerTab(id)}
                className={`relative pb-3 px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  active ? 'text-ink' : 'text-text-muted hover:text-ink'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-gold-ink' : ''}`} />
                {label}
                {active && (
                  <motion.div
                    layoutId="vendor-drawer-tab"
                    transition={{ duration: 0.2, ease: MEDOX_EASE }}
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-gold-primary rounded-full"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-page/50">
          {loading ? (
            <DetailDrawerSkeleton />
          ) : (
            <MotionTabPanel tabKey={innerTab}>
              {innerTab === 'transactions' && (
                <div className="space-y-6">
                  {/* 4 Balance Buckets */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-white rounded-xl border border-line p-3.5">
                      <div className="flex items-center justify-between text-xs text-text-muted">
                        <span>Pending</span>
                        <Clock className="w-3.5 h-3.5 text-amber-500" />
                      </div>
                      <div className="mt-1.5 text-base font-bold text-ink tabular-nums">
                        {inr(balances?.pending ?? 0)}
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-line p-3.5">
                      <div className="flex items-center justify-between text-xs text-text-muted">
                        <span>Available</span>
                        <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                      </div>
                      <div className="mt-1.5 text-base font-bold text-emerald-700 tabular-nums">
                        {inr(balances?.available ?? 0)}
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-line p-3.5">
                      <div className="flex items-center justify-between text-xs text-text-muted">
                        <span>Reserved</span>
                        <Lock className="w-3.5 h-3.5 text-blue-500" />
                      </div>
                      <div className="mt-1.5 text-base font-bold text-ink tabular-nums">
                        {inr(balances?.reserved ?? 0)}
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-line p-3.5">
                      <div className="flex items-center justify-between text-xs text-text-muted">
                        <span>Settled</span>
                        <CheckCircle2 className="w-3.5 h-3.5 text-gray-500" />
                      </div>
                      <div className="mt-1.5 text-base font-bold text-ink tabular-nums">
                        {inr(balances?.settled ?? 0)}
                      </div>
                    </div>
                  </div>

                  {/* Eligible Orders Batch Action */}
                  {eligibleOrders.length > 0 && (
                    <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-amber-900">
                          {eligibleOrders.length} eligible order{eligibleOrders.length > 1 ? 's' : ''} ready for settlement
                        </p>
                        <p className="text-[11px] text-amber-800 mt-0.5">
                          Select orders below to group them into a manual settlement batch.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() =>
                            setSelectedOrderIds(
                              selectedOrderIds.length === eligibleOrders.length
                                ? []
                                : eligibleOrders.map((o) => o.id)
                            )
                          }
                          className="h-8 px-3 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-amber-900 hover:bg-amber-50"
                        >
                          {selectedOrderIds.length === eligibleOrders.length ? 'Clear all' : 'Select all eligible'}
                        </button>
                        <button
                          disabled={creatingBatch || selectedOrderIds.length === 0}
                          onClick={handleCreateSettlement}
                          className="h-8 px-3.5 rounded-lg bg-ink text-white text-xs font-semibold disabled:opacity-40 hover:bg-nav-bg inline-flex items-center gap-1.5"
                        >
                          {creatingBatch && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          Create Batch ({selectedOrderIds.length})
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Settlement Batches */}
                  {settlements.length > 0 && (
                    <div className="bg-white rounded-xl border border-line overflow-hidden">
                      <div className="px-4 py-3 border-b border-line bg-gray-50/60 flex items-center justify-between">
                        <h3 className="text-xs font-bold text-ink uppercase tracking-wider">Settlement Batches</h3>
                        <span className="text-[11px] text-text-muted">{settlements.length} batches</span>
                      </div>
                      <div className="divide-y divide-gray-100">
                        {settlements.map((s) => (
                          <div key={s.id} className="p-4 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-bold text-ink tabular-nums">{inr(s.totalAmount)}</span>
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                                    s.status === 'paid' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                    s.status === 'approved' ? 'bg-blue-50 text-blue-700 border-blue-200' :
                                    s.status === 'reversed' ? 'bg-red-50 text-red-700 border-red-200' :
                                    'bg-amber-50 text-amber-700 border-amber-200'
                                  }`}>
                                    {s.status}
                                  </span>
                                </div>
                                <p className="text-[11px] text-text-muted mt-0.5">
                                  Batch #{s.id.slice(0, 8)} · {new Date(s.createdAt).toLocaleDateString('en-IN')}
                                  {s.reference ? ` · Ref: ${s.reference}` : ''}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 flex-wrap">
                                <button
                                  onClick={() => handleDownloadStatement(s.id)}
                                  className="h-7 px-2.5 rounded-lg border border-line text-[11px] font-semibold text-ink hover:bg-gray-50 inline-flex items-center gap-1"
                                >
                                  <Download className="w-3 h-3" /> CSV
                                </button>
                                {s.status === 'draft' && (
                                  <button
                                    disabled={settlementBusyId === s.id}
                                    onClick={() => handleApproveSettlement(s.id)}
                                    className="h-7 px-2.5 rounded-lg bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 disabled:opacity-50"
                                  >
                                    Approve
                                  </button>
                                )}
                                {(s.status === 'draft' || s.status === 'approved') && (
                                  <button
                                    disabled={settlementBusyId === s.id}
                                    onClick={() => setPayingId(payingId === s.id ? null : s.id)}
                                    className="h-7 px-2.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    Mark Paid
                                  </button>
                                )}
                                {s.status !== 'reversed' && (
                                  <button
                                    disabled={settlementBusyId === s.id}
                                    onClick={() => handleReverseSettlement(s.id)}
                                    className="h-7 px-2.5 rounded-lg border border-red-200 text-red-600 text-[11px] font-semibold hover:bg-red-50 disabled:opacity-50"
                                  >
                                    Reverse
                                  </button>
                                )}
                              </div>
                            </div>

                            {payingId === s.id && (
                              <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center gap-2">
                                <input
                                  placeholder="UTR / Bank Reference *"
                                  value={payReference}
                                  onChange={(e) => setPayReference(e.target.value)}
                                  className="h-8 px-2.5 border border-line rounded-lg text-xs flex-1 min-w-[160px]"
                                />
                                <input
                                  placeholder="Note (optional)"
                                  value={payNote}
                                  onChange={(e) => setPayNote(e.target.value)}
                                  className="h-8 px-2.5 border border-line rounded-lg text-xs flex-1 min-w-[140px]"
                                />
                                <button
                                  disabled={settlementBusyId === s.id}
                                  onClick={() => handlePaySettlement(s.id)}
                                  className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Confirm Payout
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Per-Vendor Order Transactions */}
                  <div className="bg-white rounded-xl border border-line overflow-hidden">
                    <div className="px-4 py-3 border-b border-line bg-gray-50/60 flex items-center justify-between">
                      <h3 className="text-xs font-bold text-ink uppercase tracking-wider">Vendor Transactions & Orders</h3>
                      <span className="text-[11px] text-text-muted">{orders.length} orders</span>
                    </div>
                    {orders.length === 0 ? (
                      <div className="p-8 text-center text-xs text-text-muted">No transactions found for this vendor.</div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-gray-100 bg-gray-50/40 text-[11px] text-text-muted">
                              <th className="py-2.5 px-3 w-8"></th>
                              <th className="py-2.5 px-3 font-semibold">Order</th>
                              <th className="py-2.5 px-3 font-semibold">Status</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Order Total</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Commission</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Vendor Net</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Settlement</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {orders.map((o) => (
                              <tr key={o.id} className="hover:bg-gray-50/70 transition-colors">
                                <td className="py-2.5 px-3">
                                  {o.eligible && (
                                    <input
                                      type="checkbox"
                                      checked={selectedOrderIds.includes(o.id)}
                                      onChange={() => toggleOrderSelection(o.id)}
                                      aria-label={`Select order ${o.orderId}`}
                                      className="rounded border-gray-300"
                                    />
                                  )}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-semibold text-ink font-mono">{o.orderId}</div>
                                  <div className="text-[10.5px] text-text-muted">{new Date(o.createdAt).toLocaleDateString('en-IN')}</div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-medium text-[11px]">
                                    {o.status}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right font-semibold tabular-nums">{inr(o.totalAmount)}</td>
                                <td className="py-2.5 px-3 text-right text-text-muted tabular-nums">
                                  {o.commissionAmount != null ? `${inr(o.commissionAmount)} (${(o.commissionBps ?? 0) / 100}%)` : '—'}
                                </td>
                                <td className="py-2.5 px-3 text-right font-semibold text-emerald-700 tabular-nums">
                                  {inr(o.vendorNetAmount)}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  {o.settlement ? (
                                    <span className="text-emerald-700 font-semibold">Settled</span>
                                  ) : o.eligible ? (
                                    <span className="text-amber-700 font-semibold">Eligible</span>
                                  ) : (
                                    <span className="text-gray-400">Pending</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {innerTab === 'ledger' && (
                <div className="bg-white rounded-xl border border-line overflow-hidden">
                  <div className="px-4 py-3 border-b border-line bg-gray-50/60 flex items-center justify-between">
                    <h3 className="text-xs font-bold text-ink uppercase tracking-wider">Append-Only Financial Ledger</h3>
                    <span className="text-[11px] text-text-muted">{ledger.length} entries</span>
                  </div>
                  {ledger.length === 0 ? (
                    <div className="p-8 text-center text-xs text-text-muted">No ledger entries recorded yet for this vendor.</div>
                  ) : (
                    <div className="divide-y divide-gray-100">
                      {ledger.map((entry) => {
                        const positive = Number(entry.amount) >= 0;
                        return (
                          <div key={entry.id} className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-gray-50/60">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className={`w-7 h-7 rounded-lg grid place-items-center shrink-0 mt-0.5 ${
                                positive ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'
                              }`}>
                                {positive ? <ArrowDownLeft className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-ink truncate">
                                  {entry.description || entry.entryType}
                                </div>
                                <div className="text-[11px] text-text-muted flex items-center gap-2 mt-0.5 flex-wrap">
                                  <span className="uppercase font-medium text-[10px] px-1.5 py-0.2 bg-gray-100 rounded">{entry.bucket}</span>
                                  <span>{entry.entryType}</span>
                                  {entry.orderId && <span className="font-mono">#{entry.orderId}</span>}
                                  <span>· {new Date(entry.createdAt).toLocaleString('en-IN')}</span>
                                </div>
                              </div>
                            </div>
                            <div className={`text-xs font-bold tabular-nums shrink-0 ${positive ? 'text-emerald-700' : 'text-red-600'}`}>
                              {positive ? '+' : ''}{inr(entry.amount)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {innerTab === 'profile' && (
                <div className="space-y-5">
                  {/* Commission & Pickup Settings */}
                  <div className="bg-white rounded-xl border border-line p-5 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-ink uppercase tracking-wider">Commission &amp; Fulfillment Settings</h3>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        vendor?.status === 'approved' && commissionBps !== null && pickupLoc.trim().length >= 10
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}>
                        {vendor?.status === 'approved' && commissionBps !== null && pickupLoc.trim().length >= 10
                          ? 'Setup complete · Can add products'
                          : 'Setup incomplete · Cannot add products'}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-gray-700 block">
                        Commission Override (%) {commissionBps != null ? `· Current: ${commissionBps / 100}%` : '· Required before adding products'}
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          placeholder="e.g. 10"
                          value={rateInput}
                          onChange={(e) => setRateInput(e.target.value)}
                          className="h-9 px-3 border border-line rounded-lg text-xs w-28"
                        />
                        <input
                          placeholder="Reason (optional)"
                          value={rateReason}
                          onChange={(e) => setRateReason(e.target.value)}
                          className="h-9 px-3 border border-line rounded-lg text-xs flex-1 min-w-[160px]"
                        />
                        <button
                          disabled={savingRate}
                          onClick={handleSaveRate}
                          className="h-9 px-4 rounded-lg bg-ink text-white text-xs font-semibold hover:bg-nav-bg disabled:opacity-50"
                        >
                          {savingRate ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-gray-100 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
                          <Truck className="w-3.5 h-3.5 text-gray-500" /> Full Pickup Location
                        </label>
                        {pickupLoc && (
                          <span className="text-[11px] text-emerald-700 font-medium">Saved</span>
                        )}
                      </div>
                      {pickupLoc && (
                        <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-100 text-xs text-gray-700">
                          <span className="font-semibold text-ink">Current:</span> {pickupLoc}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          placeholder="Contact / Warehouse Name"
                          value={pickupContact}
                          onChange={(e) => setPickupContact(e.target.value)}
                          className="h-9 px-3 border border-line rounded-lg text-xs"
                        />
                        <input
                          placeholder="Pickup Phone (10 digits)"
                          value={pickupPhone}
                          onChange={(e) => setPickupPhone(e.target.value)}
                          className="h-9 px-3 border border-line rounded-lg text-xs"
                        />
                        <input
                          placeholder="Full Street Address, Building / Plot *"
                          value={pickupAddress}
                          onChange={(e) => setPickupAddress(e.target.value)}
                          className="sm:col-span-2 h-9 px-3 border border-line rounded-lg text-xs"
                        />
                        <input
                          placeholder="City *"
                          value={pickupCity}
                          onChange={(e) => setPickupCity(e.target.value)}
                          className="h-9 px-3 border border-line rounded-lg text-xs"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            placeholder="State *"
                            value={pickupState}
                            onChange={(e) => setPickupState(e.target.value)}
                            className="h-9 px-3 border border-line rounded-lg text-xs"
                          />
                          <input
                            placeholder="Pincode *"
                            maxLength={6}
                            value={pickupPincode}
                            onChange={(e) => setPickupPincode(e.target.value)}
                            className="h-9 px-3 border border-line rounded-lg text-xs"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <button
                          disabled={savingPickup}
                          onClick={handleSavePickup}
                          className="h-9 px-4 rounded-lg bg-ink text-white hover:bg-nav-bg text-xs font-semibold disabled:opacity-50"
                        >
                          {savingPickup ? 'Saving...' : 'Save Pickup Location'}
                        </button>
                      </div>
                    </div>

                    {history.length > 0 && (
                      <div className="pt-3 border-t border-gray-100">
                        <p className="text-[11px] font-bold text-text-muted uppercase mb-2">Rate Change History</p>
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {history.map((h: any, idx: number) => (
                            <div key={h.id || idx} className="text-xs text-gray-600 flex items-center justify-between">
                              <span>
                                {h.previousBps != null ? `${h.previousBps / 100}%` : 'Default'} → <strong>{h.newBps / 100}%</strong>
                                {h.reason ? ` (${h.reason})` : ''}
                              </span>
                              <span className="text-[11px] text-text-muted">{new Date(h.createdAt).toLocaleDateString('en-IN')}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Business Profile Details */}
                  <div className="bg-white rounded-xl border border-line p-5 space-y-3">
                    <h3 className="text-xs font-bold text-ink uppercase tracking-wider">Business Information</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 flex items-start gap-2.5">
                        <Mail className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                        <div>
                          <div className="text-[10px] font-bold text-gray-400 uppercase">Email</div>
                          <div className="font-semibold text-ink mt-0.5 break-all">{asText(vendor?.email) || 'N/A'}</div>
                        </div>
                      </div>
                      <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 flex items-start gap-2.5">
                        <Phone className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                        <div>
                          <div className="text-[10px] font-bold text-gray-400 uppercase">Phone</div>
                          <div className="font-semibold text-ink mt-0.5">{asText(vendor?.phone) || 'N/A'}</div>
                        </div>
                      </div>
                      <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 flex items-start gap-2.5">
                        <FileText className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                        <div>
                          <div className="text-[10px] font-bold text-gray-400 uppercase">GSTIN</div>
                          <div className="font-semibold text-ink mt-0.5 font-mono">
                            {asText(vendor?.gstNumber) || asText(vendor?.gst) || 'Not Provided'}
                          </div>
                        </div>
                      </div>
                      <div className="p-3 bg-gray-50 rounded-xl border border-gray-100 flex items-start gap-2.5">
                        <Calendar className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                        <div>
                          <div className="text-[10px] font-bold text-gray-400 uppercase">Registered On</div>
                          <div className="font-semibold text-ink mt-0.5">
                            {typeof vendor?.createdAt === 'string' && !Number.isNaN(new Date(vendor.createdAt).getTime())
                              ? new Date(vendor.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
                              : 'N/A'}
                          </div>
                        </div>
                      </div>
                      <div className="sm:col-span-2 p-3 bg-gray-50 rounded-xl border border-gray-100 flex items-start gap-2.5">
                        <MapPin className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                        <div>
                          <div className="text-[10px] font-bold text-gray-400 uppercase">Business Address</div>
                          <div className="font-semibold text-ink mt-0.5 leading-relaxed whitespace-pre-wrap">
                            {formatAddress(vendor?.address) || 'N/A'}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </MotionTabPanel>
          )}
        </div>
      </motion.aside>

      {confirmAction === 'approve' && (
        <ConfirmActionModal
          title="Approve Vendor?"
          description={`Vendor: ${vendorName}`}
          warningText="This will approve the vendor to start selling on MedoxAtoZ."
          warningPoints={[
            'The vendor will be authorized to access the vendor portal',
            'They will be able to add and edit their products in the store',
          ]}
          confirmWord="CONFIRM"
          actionButtonLabel="Approve Vendor"
          actionButtonLabelAnyway="Approve Anyway"
          onConfirm={() => {
            onApprove(uid);
            setConfirmAction(null);
            onClose();
          }}
          onCancel={() => setConfirmAction(null)}
          variant="success"
        />
      )}

      {confirmAction === 'reject' && (
        <ConfirmActionModal
          title="Reject Vendor?"
          description={`Vendor: ${vendorName}`}
          warningText="Rejecting this vendor will restrict their store access."
          warningPoints={[
            'Their products will be hidden from the catalog',
            'They will see their application as rejected in their dashboard',
          ]}
          confirmWord="CONFIRM"
          actionButtonLabel="Reject Vendor"
          actionButtonLabelAnyway="Reject Anyway"
          onConfirm={() => {
            onReject(uid);
            setConfirmAction(null);
            onClose();
          }}
          onCancel={() => setConfirmAction(null)}
          variant="danger"
        />
      )}
    </motion.div>
  );
}
