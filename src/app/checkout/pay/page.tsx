'use client';

import { useEffect, useRef, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import type { load } from '@cashfreepayments/cashfree-js';
import { Loader2, Lock } from 'lucide-react';

type Gateway = NonNullable<Awaited<ReturnType<typeof load>>>;

function PayContent() {
  const params = useSearchParams();
  const session = params.get('session');
  const mode = params.get('mode');
  const order = params.get('order');
  const valid = !!session && (mode === 'production' || mode === 'sandbox');
  const [gateway, setGateway] = useState<Gateway | null>(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [inApp, setInApp] = useState<boolean | null>(null);
  const [slow, setSlow] = useState(false);
  const busy = useRef(false);
  const handedOff = useRef(false);
  const autoStarted = useRef(false);
  const statusUrl = order && /^[A-Za-z0-9_-]{1,64}$/.test(order)
    ? '/checkout/status?cashfree_order_id=' + encodeURIComponent(order) + (inApp ? '' : '&app=1')
    : null;

  const openBrowser = () => {
    const bridge = (window as any).ReactNativeWebView;
    if (!bridge?.postMessage) return;
    try {
      bridge.postMessage(JSON.stringify({
        type: 'open-checkout',
        payload: { url: window.location.href, cashfreeOrderId: order },
      }));
    } catch {
      setError('Your browser could not open. Tap Open payment in browser to try again.');
    }
  };

  useEffect(() => {
    const embedded = Boolean((window as any).ReactNativeWebView) || navigator.userAgent.includes('MedoxApp/');
    setInApp(embedded);
    if (valid && embedded && !handedOff.current) {
      handedOff.current = true;
      openBrowser();
    }
    // One handoff per mounted screen. Payment runs only in the external browser.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (inApp !== false) return;
    if (!valid) { setError('Missing or invalid payment session. Return to checkout to try again.'); return; }
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) setError('Cashfree is taking too long to load. Check your connection and reload this page.');
    }, 20000);
    import('@cashfreepayments/cashfree-js').then(({ load }) => load({ mode: mode === 'production' ? 'production' : 'sandbox' }))
      .then(result => {
        if (!result) throw new Error('Gateway unavailable');
        if (!cancelled) { setGateway(result); setError(''); }
      })
      .catch(() => { if (!cancelled) setError('Could not load Cashfree. Check your connection and reload this page.'); })
      .finally(() => clearTimeout(timer));
    return () => { cancelled = true; clearTimeout(timer); };
  }, [valid, session, mode, inApp]);

  useEffect(() => {
    if (!starting) return;
    const timer = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(timer);
  }, [starting]);

  const startPayment = async () => {
    if (!gateway || !session || busy.current || inApp !== false || (window as any).ReactNativeWebView || navigator.userAgent.includes('MedoxApp/')) return;
    busy.current = true;
    setStarting(true);
    setSlow(false);
    setError('');
    try {
      // Same-tab navigation stays entirely inside the external browser.
      const result = await gateway.checkout({ paymentSessionId: session, redirectTarget: '_self' });
      if (result?.error) {
        const code = typeof result.error.code === 'string' ? result.error.code.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) : '';
        setError('Cashfree could not open this payment session.' + (code ? ` Reference: ${code}.` : '') + ' Retry below or check payment status.');
      } else if (result?.redirect) {
        // Cashfree owns this navigation. Keep the guard until the page leaves.
        return;
      } else if (result?.paymentDetails && statusUrl) {
        window.location.assign(statusUrl);
        return;
      } else {
        setError('The payment page did not open. Please retry or check payment status.');
      }
    } catch {
      setError('Could not open Cashfree. Please check your connection and retry. If you already paid, check payment status.');
    }
    busy.current = false;
    setStarting(false);
  };

  useEffect(() => {
    if (gateway && inApp === false && !autoStarted.current) {
      autoStarted.current = true;
      void startPayment();
    }
    // The manual button retries the same session if automatic opening fails.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateway, inApp]);

  return (
    <main className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-5 py-12 text-center">
      <div className="w-full max-w-sm rounded-2xl bg-white border border-gray-200 p-6 shadow-sm">
        <Lock className="mx-auto mb-3 h-7 w-7 text-emerald-600" />
        <h1 className="text-xl font-semibold text-gray-900">Secure Cashfree payment</h1>
        <p className="mt-2 text-sm text-gray-600">{inApp ? 'Complete payment in the secure browser window. If it did not open, tap the button below.' : 'Continue to Cashfree to choose your payment method.'}</p>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        {inApp === false && !error && !gateway && <p role="status" className="mt-4 flex items-center justify-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Loading gateway…</p>}
        {inApp === false && gateway && (
          <button type="button" onClick={startPayment} disabled={starting}
            className="mt-5 w-full rounded-xl bg-gold-primary px-4 py-3 font-semibold text-ink disabled:opacity-60">
            {starting ? 'Opening Cashfree…' : 'Continue to Cashfree'}
          </button>
        )}
        {slow && <p role="status" className="mt-4 text-sm text-gray-600">Still waiting for the payment page. You can reload to reopen the same payment session, or check status if you already paid.</p>}
        {((error && !gateway) || slow) && valid && (
          <button type="button" onClick={() => window.location.reload()}
            className="mt-4 rounded-xl border border-gray-300 px-5 py-3 font-semibold text-ink">Reload payment page</button>
        )}
        {inApp && !starting && <button type="button" onClick={openBrowser} className="mt-4 block w-full text-sm font-medium text-gray-700 underline">Open payment in browser</button>}
        {statusUrl && <a href={statusUrl} className="mt-4 block text-sm font-medium text-gray-600 underline">Check payment status</a>}
        <p className="mt-4 text-xs text-gray-500">Your order is confirmed only after payment verification.</p>
      </div>
    </main>
  );
}

export default function PayPage() {
  return <Suspense fallback={<div className="min-h-screen grid place-items-center"><Loader2 className="h-8 w-8 animate-spin" /></div>}><PayContent /></Suspense>;
}
