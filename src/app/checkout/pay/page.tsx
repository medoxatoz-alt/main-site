'use client';

import { useEffect, useRef, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { load } from '@cashfreepayments/cashfree-js';
import { Loader2, Lock } from 'lucide-react';

type Gateway = NonNullable<Awaited<ReturnType<typeof load>>>;

// This page opens in the system browser from the Medox WebView. Starting
// checkout on a tap preserves browser user activation for payment redirects.
function PayContent() {
  const params = useSearchParams();
  const session = params.get('session');
  const mode = params.get('mode');
  const order = params.get('order');
  const valid = !!session && (mode === 'production' || mode === 'sandbox');
  const [gateway, setGateway] = useState<Gateway | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [starting, setStarting] = useState(false);
  const busy = useRef(false);
  const statusUrl = order && /^[A-Za-z0-9_-]{1,64}$/.test(order)
    ? '/checkout/status?cashfree_order_id=' + encodeURIComponent(order) + '&app=1'
    : null;

  useEffect(() => {
    setGateway(null);
    setError('');
    if (!valid) { setError('Missing or invalid payment session.'); return; }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Gateway loading timed out')), 20000);
    });
    Promise.race([load({ mode: mode === 'production' ? 'production' : 'sandbox' }), timeout])
      .then(result => {
        if (!result) throw new Error('Gateway unavailable');
        if (!cancelled) setGateway(result);
      })
      .catch(() => { if (!cancelled) setError('Could not load Cashfree. Check your connection and retry.'); })
      .finally(() => clearTimeout(timer));
    return () => { cancelled = true; clearTimeout(timer); };
  }, [valid, session, mode, attempt]);

  const startPayment = async () => {
    if (!gateway || !session || busy.current) return;
    busy.current = true;
    setStarting(true);
    try {
      const result = await gateway.checkout({ paymentSessionId: session, redirectTarget: '_self' });
      if (result?.redirect) return;
      if (statusUrl) { window.location.assign(statusUrl); return; }
      setError('Check your order status before trying to pay again.');
    } catch {
      setError('Payment status is unconfirmed. Check your order before paying again.');
    } finally {
      busy.current = false;
      setStarting(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-5 py-12 text-center">
      <div className="w-full max-w-sm rounded-2xl bg-white border border-gray-200 p-6 shadow-sm">
        <Lock className="mx-auto mb-3 h-7 w-7 text-emerald-600" />
        <h1 className="text-xl font-semibold text-gray-900">Secure Cashfree payment</h1>
        <p className="mt-2 text-sm text-gray-600">Continue to Cashfree to choose your payment method.</p>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        {!error && !gateway && <p role="status" className="mt-4 flex items-center justify-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Loading gateway…</p>}
        {!error && gateway && (
          <button type="button" onClick={startPayment} disabled={starting}
            className="mt-5 w-full rounded-xl bg-gold-primary px-4 py-3 font-semibold text-ink disabled:opacity-60">
            {starting ? 'Opening Cashfree…' : 'Continue to Cashfree'}
          </button>
        )}
        {error && valid && !starting && !gateway && (
          <button type="button" onClick={() => setAttempt(n => n + 1)}
            className="mt-4 rounded-xl bg-gold-primary px-5 py-3 font-semibold text-ink">Retry loading</button>
        )}
        {statusUrl && <a href={statusUrl} className="mt-4 block text-sm font-medium text-gray-600 underline">Return to Medox and check status</a>}
      </div>
    </main>
  );
}

export default function PayPage() {
  return <Suspense fallback={<div className="min-h-screen grid place-items-center"><Loader2 className="h-8 w-8 animate-spin" /></div>}><PayContent /></Suspense>;
}
