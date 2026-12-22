'use client';

import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/api';
import toast from 'react-hot-toast';

const rupees = (n: number | null | undefined) => n == null ? 'Not configured' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n);
const percentToBps = (s: string) => s.trim() === '' ? NaN : Math.round(Number(s) * 100);

function RateEditor({ vendor, summary, onSaved }: { vendor: any; summary: { pending: number; recorded: number; unpriced: number }; onSaved: () => void }) {
  const [rate, setRate] = useState(vendor.commissionBps == null ? '' : String(vendor.commissionBps / 100));
  const [busy, setBusy] = useState(false);
  const [pickupBusy, setPickupBusy] = useState(false);
  const [pickup, setPickup] = useState(vendor.shiprocketPickupLocation || '');
  async function save() {
    if (busy) return;
    const bps = percentToBps(rate);
    if (!Number.isInteger(bps) || bps < 0 || bps > 10000) { toast.error('Enter a rate from 0 to 100%.'); return; }
    setBusy(true);
    try { await api.put('/commissions/vendors/' + vendor.uid, { commissionBps: bps }); toast.success('Commission rate saved.'); onSaved(); }
    catch { toast.error('Could not save commission rate.'); } finally { setBusy(false); }
  }
  async function savePickup() {
    if (pickupBusy) return;
    setPickupBusy(true);
    try { await api.put('/commissions/vendors/' + vendor.uid + '/pickup', { location: pickup }); toast.success('Pickup location saved.'); onSaved(); }
    catch { toast.error('Could not save pickup location.'); } finally { setPickupBusy(false); }
  }
  return <div className="py-3 border-b border-line"><div className="flex flex-wrap items-center gap-2">
    <span className="flex-1 font-medium">{vendor.name}</span>
    <input aria-label={'Commission percentage for ' + vendor.name} type="number" min="0" max="100" step="0.01" value={rate} onChange={e => setRate(e.target.value)} className="w-24 border rounded-lg p-2" /> <span>%</span>
    <button disabled={busy} onClick={save} className="border rounded-lg px-3 py-2 disabled:opacity-50">{busy ? 'Saving...' : 'Save rate'}</button>
    <input aria-label={'Shiprocket pickup for ' + vendor.name} placeholder="Shiprocket pickup name" value={pickup} onChange={e => setPickup(e.target.value)} className="border rounded-lg p-2" />
    <button disabled={pickupBusy} onClick={savePickup} className="border rounded-lg px-3 py-2 disabled:opacity-50">{pickupBusy ? 'Saving...' : 'Save pickup'}</button>
  </div><p className="mt-2 text-xs text-gray-600">Delivered net pending {rupees(summary.pending)} · Recorded {rupees(summary.recorded)} · {summary.unpriced} without a rate</p></div>;
}
function SettlementButton({ order, onSaved }: { order: any; onSaved: () => void }) {
  const [recording, setRecording] = useState(false);
  async function record() {
    if (recording) return;
    const reference = window.prompt('Enter the bank transfer reference for the payment already made.');
    if (!reference) return;
    let bps: number | undefined;
    if (order.commissionBps == null) {
      const rate = window.prompt('Historical order: enter the commission percentage to record.');
      if (rate === null) return;
      bps = percentToBps(rate);
      if (!Number.isInteger(bps) || bps < 0 || bps > 10000) { toast.error('Invalid rate.'); return; }
    }
    if (!window.confirm('Confirm the transfer has already been made and record it?')) return;
    setRecording(true);
    try { await api.post('/commissions/orders/' + order.id + '/settlement', { reference: reference.trim(), ...(bps === undefined ? {} : { commissionBps: bps }) }); toast.success('Settlement recorded.'); onSaved(); }
    catch { toast.error('Could not record settlement. Check eligibility and reference.'); }
    finally { setRecording(false); }
  }
  return <button disabled={recording} onClick={record} className="border rounded-lg px-3 py-2 disabled:opacity-50">{recording ? 'Recording...' : 'Record transfer'}</button>;
}
export default function CommissionsTab({ vendor = false }: { vendor?: boolean }) {
  const [vendors, setVendors] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    try {
      if (vendor) { setOrders((await api.get('/commissions/me')).data); }
      else {
        const [v, o] = await Promise.all([api.get('/commissions/vendors'), api.get('/commissions/orders')]);
        setVendors(v.data); setOrders(o.data);
      }
      setError(false);
    } catch { setError(true); }
  }, [vendor]);
  useEffect(() => { void load(); }, [load]);
  const summarize = (uid?: string) => orders.filter(o => o.status === 'Delivered' && (!uid || o.vendorId === uid)).reduce((s, o) => {
    if (o.vendorNetAmount == null) s.unpriced++;
    else if (o.settlement) s.recorded += Number(o.vendorNetAmount) || 0;
    else s.pending += Number(o.vendorNetAmount) || 0;
    return s;
  }, { pending: 0, recorded: 0, unpriced: 0 });
  if (error) return <button onClick={() => void load()}>Could not load commissions. Retry</button>;
  return <div className="space-y-6">
    {!vendor && <section className="bg-white border border-line rounded-xl p-5"><h2 className="font-semibold text-lg">Vendor commission rates</h2>
      <p className="text-sm text-gray-600">Changes apply to future orders. Existing orders retain their recorded rate.</p>
      {vendors.map(v => <RateEditor key={v.uid + ':' + v.commissionBps} vendor={v} summary={summarize(v.uid)} onSaved={() => void load()} />)}
    </section>}
    <section className="bg-white border border-line rounded-xl p-5"><h2 className="font-semibold text-lg">{vendor ? 'My commission records' : 'Manual settlements'}</h2>
      {vendor && <p className="text-sm text-gray-600">Delivered net pending {rupees(summarize().pending)} · Recorded {rupees(summarize().recorded)}</p>}
      <p className="text-sm text-gray-600 mb-4">{vendor ? 'Commission and settlement records for your orders.' : 'Record transfers after paying vendors outside the application. Only delivered online orders can be recorded.'}</p>
      <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr className="border-b"><th className="p-2">Order</th>{!vendor && <th>Vendor</th>}<th>Status</th><th>Order total</th><th>Commission</th><th>Vendor net</th><th>Settlement</th></tr></thead>
      <tbody>{orders.map(o => <tr key={o.id} className="border-b"><td className="p-2">{o.orderId || o.id}</td>{!vendor && <td>{o.vendorName}</td>}<td>{o.status}</td><td>{rupees(o.totalAmount)}</td><td>{rupees(o.commissionAmount)}{o.commissionBps != null && ' (' + o.commissionBps / 100 + '%)'}</td><td>{rupees(o.vendorNetAmount)}</td><td className="p-2">{o.settlement ? 'Recorded: ' + o.settlement.reference : !vendor && o.eligible ? <SettlementButton order={o} onSaved={() => void load()} /> : 'Not recorded'}</td></tr>)}</tbody></table></div>
      {!orders.length && <p className="text-sm text-gray-500 mt-3">No commission records yet.</p>}
    </section>
  </div>;
}
