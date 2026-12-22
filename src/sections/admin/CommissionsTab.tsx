'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { usePagination } from '@/hooks/usePagination';
import PaginationBar from '@/components/PaginationBar';

const rupees = (n: number | null | undefined) =>
  n == null ? 'Not configured' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n);
const percentToBps = (s: string) => (s.trim() === '' ? NaN : Math.round(Number(s) * 100));

function RateEditor({
  vendor,
  summary,
  onSaved,
}: {
  vendor: any;
  summary: { pending: number; recorded: number; unpriced: number };
  onSaved: () => void;
}) {
  const [rate, setRate] = useState(vendor.commissionBps == null ? '' : String(vendor.commissionBps / 100));
  const [busy, setBusy] = useState(false);
  const [pickupBusy, setPickupBusy] = useState(false);
  const [pickup, setPickup] = useState(vendor.shiprocketPickupLocation || '');

  async function save() {
    if (busy) return;
    const bps = percentToBps(rate);
    if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
      toast.error('Enter a rate from 0 to 100%.');
      return;
    }
    setBusy(true);
    try {
      await api.put('/commissions/vendors/' + vendor.uid, { commissionBps: bps });
      toast.success('Commission rate saved.');
      onSaved();
    } catch {
      toast.error('Could not save commission rate.');
    } finally {
      setBusy(false);
    }
  }

  async function savePickup() {
    if (pickupBusy) return;
    setPickupBusy(true);
    try {
      await api.put('/commissions/vendors/' + vendor.uid + '/pickup', { location: pickup });
      toast.success('Pickup location saved.');
      onSaved();
    } catch {
      toast.error('Could not save pickup location.');
    } finally {
      setPickupBusy(false);
    }
  }

  return (
    <div className="py-3 border-b border-line">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 font-medium">{vendor.name}</span>
        <input
          aria-label={'Commission percentage for ' + vendor.name}
          type="number"
          min="0"
          max="100"
          step="0.01"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          className="w-24 border rounded-lg p-2"
        />{' '}
        <span>%</span>
        <button disabled={busy} onClick={save} className="border rounded-lg px-3 py-2 disabled:opacity-50">
          {busy ? 'Saving...' : 'Save rate'}
        </button>
        <input
          aria-label={'Shiprocket pickup for ' + vendor.name}
          placeholder="Shiprocket pickup name"
          value={pickup}
          onChange={(e) => setPickup(e.target.value)}
          className="border rounded-lg p-2"
        />
        <button disabled={pickupBusy} onClick={savePickup} className="border rounded-lg px-3 py-2 disabled:opacity-50">
          {pickupBusy ? 'Saving...' : 'Save pickup'}
        </button>
      </div>
      <p className="mt-2 text-xs text-gray-600">
        Delivered net pending {rupees(summary.pending)} · Recorded {rupees(summary.recorded)} · {summary.unpriced} without a rate
      </p>
    </div>
  );
}

function InlineSettlementForm({ order, onSaved }: { order: any; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState('');
  const [rateStr, setRateStr] = useState('');
  const [recording, setRecording] = useState(false);

  async function submit() {
    if (recording) return;
    const ref = reference.trim();
    if (!/^[A-Za-z0-9_-]{4,100}$/.test(ref)) {
      toast.error('Enter a valid transfer reference (4-100 alphanumeric/_/- chars).');
      return;
    }
    let bps: number | undefined;
    if (order.commissionBps == null) {
      bps = percentToBps(rateStr);
      if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
        toast.error('Enter a valid commission percentage (0-100%).');
        return;
      }
    }
    setRecording(true);
    try {
      await api.post('/commissions/orders/' + order.id + '/settlement', {
        reference: ref,
        ...(bps === undefined ? {} : { commissionBps: bps }),
      });
      toast.success('Settlement recorded.');
      setOpen(false);
      setReference('');
      onSaved();
    } catch {
      toast.error('Could not record settlement. Check eligibility and reference.');
    } finally {
      setRecording(false);
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="border rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-gray-50">
        Record transfer
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 min-w-[200px] p-2 bg-gray-50 border rounded-lg">
      <input
        value={reference}
        onChange={(e) => setReference(e.target.value)}
        placeholder="UTR / Bank ref"
        className="border rounded px-2 py-1 text-xs bg-white"
      />
      {order.commissionBps == null && (
        <input
          type="number"
          min="0"
          max="100"
          step="0.01"
          value={rateStr}
          onChange={(e) => setRateStr(e.target.value)}
          placeholder="Commission %"
          className="border rounded px-2 py-1 text-xs bg-white"
        />
      )}
      <div className="flex gap-1.5">
        <button
          disabled={recording}
          onClick={submit}
          className="px-2.5 py-1 bg-gray-900 text-white rounded text-xs font-medium disabled:opacity-50"
        >
          {recording ? 'Saving...' : 'Confirm'}
        </button>
        <button onClick={() => setOpen(false)} className="px-2.5 py-1 border rounded text-xs bg-white">
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function CommissionsTab({ vendor = false }: { vendor?: boolean }) {
  const [vendors, setVendors] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [balances, setBalances] = useState<any>(null);
  const [defaultBps, setDefaultBps] = useState<string>('');
  const [savingDefault, setSavingDefault] = useState(false);
  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');
  const [payModalId, setPayModalId] = useState<string | null>(null);
  const [payRef, setPayRef] = useState('');
  const [payProof, setPayProof] = useState('');
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      if (vendor) {
        const [meRes, balRes, setRes] = await Promise.all([
          api.get('/commissions/me'),
          api.get('/commissions/me/balances').catch(() => ({ data: null })),
          api.get('/commissions/settlements').catch(() => ({ data: [] })),
        ]);
        setOrders(Array.isArray(meRes.data) ? meRes.data : []);
        setBalances(balRes.data);
        setSettlements(Array.isArray(setRes.data) ? setRes.data : []);
      } else {
        const [v, o, d, s] = await Promise.all([
          api.get('/commissions/vendors'),
          api.get('/commissions/orders'),
          api.get('/commissions/default').catch(() => ({ data: { defaultCommissionBps: null } })),
          api.get('/commissions/settlements').catch(() => ({ data: [] })),
        ]);
        setVendors(Array.isArray(v.data) ? v.data : []);
        setOrders(Array.isArray(o.data) ? o.data : []);
        setSettlements(Array.isArray(s.data) ? s.data : []);
        const bpsVal = d.data?.defaultCommissionBps;
        setDefaultBps(bpsVal == null ? '' : String(bpsVal / 100));
      }
      setError(false);
    } catch {
      setError(true);
    }
  }, [vendor]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (vendorFilter && o.vendorId !== vendorFilter) return false;
      if (!q) return true;
      return (
        String(o.orderId || o.id).toLowerCase().includes(q) ||
        String(o.vendorName || '').toLowerCase().includes(q) ||
        String(o.status || '').toLowerCase().includes(q)
      );
    });
  }, [orders, search, vendorFilter]);

  const { page, totalPages, slice: pageItems, setPage } = usePagination(filteredOrders, 20);

  const summarize = (uid?: string) =>
    orders
      .filter((o) => o.status === 'Delivered' && (!uid || o.vendorId === uid))
      .reduce(
        (s, o) => {
          if (o.vendorNetAmount == null) s.unpriced++;
          else if (o.settlement) s.recorded += Number(o.vendorNetAmount) || 0;
          else s.pending += Number(o.vendorNetAmount) || 0;
          return s;
        },
        { pending: 0, recorded: 0, unpriced: 0 },
      );

  async function saveDefaultRate() {
    const bps = percentToBps(defaultBps);
    if (!Number.isInteger(bps) || bps < 0 || bps > 10000) {
      toast.error('Enter a default rate from 0 to 100%.');
      return;
    }
    setSavingDefault(true);
    try {
      await api.put('/commissions/default', { commissionBps: bps });
      toast.success('Platform default commission saved.');
      void load();
    } catch {
      toast.error('Failed to save default rate.');
    } finally {
      setSavingDefault(false);
    }
  }

  async function handleSettlementAction(id: string, action: 'approve' | 'reverse') {
    try {
      await api.patch(`/commissions/settlements/${id}/${action}`, {});
      toast.success(`Settlement ${action === 'approve' ? 'approved' : 'reversed'}.`);
      void load();
    } catch {
      toast.error(`Could not ${action} settlement.`);
    }
  }

  async function handlePaySettlement() {
    if (!payModalId) return;
    if (!/^[A-Za-z0-9_-]{4,100}$/.test(payRef.trim())) {
      toast.error('Enter a valid transfer reference (4-100 chars).');
      return;
    }
    try {
      await api.patch(`/commissions/settlements/${payModalId}/pay`, {
        reference: payRef.trim(),
        ...(payProof.trim() ? { proofUrl: payProof.trim() } : {}),
      });
      toast.success('Settlement marked as paid.');
      setPayModalId(null);
      setPayRef('');
      setPayProof('');
      void load();
    } catch {
      toast.error('Failed to record settlement payment.');
    }
  }

  if (error) return <button onClick={() => void load()}>Could not load commissions. Retry</button>;

  return (
    <div className="space-y-6">
      {vendor && balances && (
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white border border-line rounded-xl p-4">
            <p className="text-xs text-gray-500">Pending (In-Transit)</p>
            <p className="text-lg font-bold tabular-nums mt-1">{rupees(balances.pending)}</p>
          </div>
          <div className="bg-white border border-line rounded-xl p-4">
            <p className="text-xs text-gray-500">Available for Payout</p>
            <p className="text-lg font-bold text-emerald-700 tabular-nums mt-1">{rupees(balances.available)}</p>
          </div>
          <div className="bg-white border border-line rounded-xl p-4">
            <p className="text-xs text-gray-500">Reserved in Payouts</p>
            <p className="text-lg font-bold text-amber-700 tabular-nums mt-1">{rupees(balances.reserved)}</p>
          </div>
          <div className="bg-white border border-line rounded-xl p-4">
            <p className="text-xs text-gray-500">Total Settled</p>
            <p className="text-lg font-bold tabular-nums mt-1">{rupees(balances.settled)}</p>
          </div>
        </section>
      )}

      {!vendor && (
        <section className="bg-white border border-line rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <h2 className="font-semibold text-lg">Platform default commission</h2>
              <p className="text-xs text-gray-600">Applied to new orders when a vendor has no custom override.</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={defaultBps}
                onChange={(e) => setDefaultBps(e.target.value)}
                placeholder="e.g. 5"
                className="w-24 border rounded-lg p-2 text-sm"
              />
              <span className="text-sm">%</span>
              <button
                disabled={savingDefault}
                onClick={saveDefaultRate}
                className="border rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50"
              >
                {savingDefault ? 'Saving...' : 'Save default'}
              </button>
            </div>
          </div>

          <div>
            <h2 className="font-semibold text-lg">Vendor commission rates</h2>
            <p className="text-sm text-gray-600">Changes apply to future orders. Existing orders retain their recorded rate.</p>
            {vendors.map((v) => (
              <RateEditor key={v.uid + ':' + v.commissionBps} vendor={v} summary={summarize(v.uid)} onSaved={() => void load()} />
            ))}
          </div>
        </section>
      )}

      {settlements.length > 0 && (
        <section className="bg-white border border-line rounded-xl p-5">
          <h2 className="font-semibold text-lg mb-3">Settlement Batches</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b">
                  <th className="p-2">ID</th>
                  <th>Status</th>
                  <th>Amount</th>
                  <th>Reference</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {settlements.map((s) => (
                  <tr key={s.id} className="border-b">
                    <td className="p-2 font-mono text-xs">{s.id.slice(0, 8)}</td>
                    <td className="capitalize">{s.status}</td>
                    <td>{rupees(s.totalAmount)}</td>
                    <td className="font-mono text-xs">{s.reference || '—'}</td>
                    <td className="p-2 flex flex-wrap gap-2">
                      {!vendor && s.status === 'draft' && (
                        <button onClick={() => void handleSettlementAction(s.id, 'approve')} className="border rounded px-2 py-1 text-xs">
                          Approve
                        </button>
                      )}
                      {!vendor && (s.status === 'approved' || s.status === 'processing') && (
                        <button onClick={() => setPayModalId(s.id)} className="border rounded px-2 py-1 text-xs bg-gray-900 text-white">
                          Mark Paid
                        </button>
                      )}
                      {!vendor && ['draft', 'approved', 'paid'].includes(s.status) && (
                        <button onClick={() => void handleSettlementAction(s.id, 'reverse')} className="border rounded px-2 py-1 text-xs text-red-600">
                          Reverse
                        </button>
                      )}
                      <a
                        href={`${api.defaults.baseURL}/commissions/settlements/${s.id}/statement?format=csv`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="border rounded px-2 py-1 text-xs text-gray-700"
                      >
                        CSV
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {payModalId && (
            <div className="mt-4 p-4 bg-gray-50 border rounded-xl flex flex-wrap items-center gap-2">
              <input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Bank / UPI transaction reference"
                className="border rounded-lg px-3 py-1.5 text-sm bg-white"
              />
              <input
                value={payProof}
                onChange={(e) => setPayProof(e.target.value)}
                placeholder="Proof URL (optional https://)"
                className="border rounded-lg px-3 py-1.5 text-sm bg-white"
              />
              <button onClick={handlePaySettlement} className="px-3 py-1.5 bg-gray-900 text-white rounded-lg text-sm">
                Confirm Paid
              </button>
              <button onClick={() => setPayModalId(null)} className="px-3 py-1.5 border rounded-lg text-sm bg-white">
                Cancel
              </button>
            </div>
          )}
        </section>
      )}

      <section className="bg-white border border-line rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-semibold text-lg">{vendor ? 'My commission records' : 'Manual settlements'}</h2>
            {vendor && (
              <p className="text-sm text-gray-600">
                Delivered net pending {rupees(summarize().pending)} · Recorded {rupees(summarize().recorded)}
              </p>
            )}
            <p className="text-sm text-gray-600">
              {vendor
                ? 'Commission and settlement records for your orders.'
                : 'Record transfers after paying vendors outside the application. Only delivered online orders can be recorded.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order or vendor..."
              className="border rounded-lg px-3 py-1.5 text-sm"
            />
            {!vendor && vendors.length > 0 && (
              <select
                value={vendorFilter}
                onChange={(e) => setVendorFilter(e.target.value)}
                className="border rounded-lg px-3 py-1.5 text-sm bg-white"
              >
                <option value="">All vendors</option>
                {vendors.map((v) => (
                  <option key={v.uid} value={v.uid}>
                    {v.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b">
                <th className="p-2">Order</th>
                {!vendor && <th>Vendor</th>}
                <th>Status</th>
                <th>Order total</th>
                <th>Commission</th>
                <th>Vendor net</th>
                <th>Settlement</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((o) => (
                <tr key={o.id} className="border-b">
                  <td className="p-2">{o.orderId || o.id}</td>
                  {!vendor && <td>{o.vendorName}</td>}
                  <td>{o.status}</td>
                  <td>{rupees(o.totalAmount)}</td>
                  <td>
                    {rupees(o.commissionAmount)}
                    {o.commissionBps != null && ' (' + o.commissionBps / 100 + '%)'}
                  </td>
                  <td>{rupees(o.vendorNetAmount)}</td>
                  <td className="p-2">
                    {o.settlement ? (
                      'Recorded: ' + o.settlement.reference
                    ) : !vendor && o.eligible ? (
                      <InlineSettlementForm order={o} onSaved={() => void load()} />
                    ) : (
                      'Not recorded'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PaginationBar page={page} totalPages={totalPages} total={filteredOrders.length} pageSize={20} setPage={setPage} />
        {!filteredOrders.length && <p className="text-sm text-gray-500 mt-3">No commission records yet.</p>}
      </section>
    </div>
  );
}
