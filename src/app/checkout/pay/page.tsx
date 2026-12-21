'use client';

import { useEffect, useRef, useState, Suspense, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import type { load } from '@cashfreepayments/cashfree-js';
import { Loader2, Lock, RefreshCw, ExternalLink } from 'lucide-react';
import {
  dispatchOpenCheckout,
  isEmbeddedWebView,
  logCheckoutDiagnostic,
  waitForNativeBridge,
} from '@/lib/nativeCheckoutBridge';

type Gateway = NonNullable<Awaited<ReturnType<typeof load>>>;

type PayLifecycleState =
  | 'VALIDATING'
  | 'WAITING_FOR_NATIVE_BRIDGE'
  | 'HANDOFF_DISPATCHED'
  | 'RECOVERY_AVAILABLE'
  | 'INITIALIZING_CASHFREE'
  | 'CASHFREE_READY'
  | 'CHECKOUT_INVOKED'
  | 'ERROR';

function PayContent() {
  const params = useSearchParams();
  const session = params.get('session');
  const mode = params.get('mode');
  const order = params.get('order');
  const valid = Boolean(session && session.length <= 512 && (mode === 'production' || mode === 'sandbox'));

  const [state, setState] = useState<PayLifecycleState>('VALIDATING');
  const [inApp, setInApp] = useState<boolean | null>(null);
  const [gateway, setGateway] = useState<Gateway | null>(null);
  const [error, setError] = useState('');
  const [slow, setSlow] = useState(false);

  const handoffDispatched = useRef(false);
  const checkoutBusy = useRef(false);
  const autoStarted = useRef(false);

  const statusUrl =
    order && /^[A-Za-z0-9_-]{1,64}$/.test(order)
      ? `/checkout/status?cashfree_order_id=${encodeURIComponent(order)}${inApp ? '' : '&app=1'}`
      : null;

  const attemptNativeHandoff = useCallback(async (signal?: AbortSignal) => {
    if (!valid || handoffDispatched.current) return;
    setState('WAITING_FOR_NATIVE_BRIDGE');
    setError('');

    const available = await waitForNativeBridge({ signal });
    if (signal?.aborted) return;

    if (!available) {
      setState('RECOVERY_AVAILABLE');
      setError('Could not open the secure browser automatically. Tap below to continue.');
      return;
    }

    logCheckoutDiagnostic('NATIVE_BRIDGE_AVAILABLE');
    const dispatched = dispatchOpenCheckout({
      url: window.location.href,
      cashfreeOrderId: order,
    });

    if (dispatched) {
      handoffDispatched.current = true;
      logCheckoutDiagnostic('CHECKOUT_MESSAGE_DISPATCHED');
      setState('HANDOFF_DISPATCHED');
    } else {
      setState('RECOVERY_AVAILABLE');
      setError('Your browser could not open automatically. Tap Open payment in browser to try again.');
    }
  }, [valid, order]);

  // Step 1: Detect environment and either hand off to system browser (in-app)
  // or initialize Cashfree SDK (external browser).
  useEffect(() => {
    logCheckoutDiagnostic('CHECKOUT_PAGE_LOADED', { valid });
    if (!valid) {
      setError('Missing or invalid payment session. Return to checkout to try again.');
      setState('ERROR');
      return;
    }

    const embedded = isEmbeddedWebView();
    setInApp(embedded);

    if (embedded) {
      const controller = new AbortController();
      void attemptNativeHandoff(controller.signal);
      return () => controller.abort();
    }

    logCheckoutDiagnostic('EXTERNAL_BROWSER_PAGE_LOADED');
    setState('INITIALIZING_CASHFREE');
  }, [valid, attemptNativeHandoff]);

  // Step 2: Load Cashfree JS SDK only when running in the external browser.
  useEffect(() => {
    if (inApp !== false || !valid) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) {
        setError('Cashfree is taking too long to load. Check your connection and reload this page.');
        setState('ERROR');
      }
    }, 20000);

    import('@cashfreepayments/cashfree-js')
      .then(({ load: loadCashfree }) =>
        loadCashfree({ mode: mode === 'production' ? 'production' : 'sandbox' }),
      )
      .then((result) => {
        if (!result) throw new Error('Gateway unavailable');
        if (!cancelled) {
          logCheckoutDiagnostic('CASHFREE_SDK_LOADED', { mode: mode || 'sandbox' });
          setGateway(result);
          setError('');
          setState('CASHFREE_READY');
        }
      })
      .catch(() => {
        if (!cancelled) {
          logCheckoutDiagnostic('CASHFREE_CHECKOUT_ERROR', { stage: 'sdk_load' });
          setError('Could not load Cashfree. Check your connection and reload this page.');
          setState('ERROR');
        }
      })
      .finally(() => clearTimeout(timer));

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [valid, mode, inApp]);

  useEffect(() => {
    if (state !== 'CHECKOUT_INVOKED') return;
    const timer = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(timer);
  }, [state]);

  const startPayment = useCallback(async () => {
    if (!gateway || !session || checkoutBusy.current || inApp !== false || isEmbeddedWebView()) {
      return;
    }
    checkoutBusy.current = true;
    setState('CHECKOUT_INVOKED');
    setSlow(false);
    setError('');
    logCheckoutDiagnostic('CASHFREE_CHECKOUT_INVOKED');

    try {
      const result = await gateway.checkout({
        paymentSessionId: session,
        redirectTarget: '_self',
      });
      if (result?.error) {
        const code =
          typeof result.error.code === 'string'
            ? result.error.code.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80)
            : '';
        logCheckoutDiagnostic('CASHFREE_CHECKOUT_ERROR', { code: code || 'unknown' });
        setError(
          'Cashfree could not open this payment session.' +
            (code ? ` Reference: ${code}.` : '') +
            ' Retry below or check payment status.',
        );
        setState('RECOVERY_AVAILABLE');
      } else if (result?.redirect) {
        // Cashfree owns this navigation; keep guard until the page leaves.
        return;
      } else if (result?.paymentDetails && statusUrl) {
        window.location.assign(statusUrl);
        return;
      } else {
        logCheckoutDiagnostic('CASHFREE_CHECKOUT_ERROR', { reason: 'no_redirect' });
        setError('The payment page did not open. Please retry or check payment status.');
        setState('RECOVERY_AVAILABLE');
      }
    } catch {
      logCheckoutDiagnostic('CASHFREE_CHECKOUT_ERROR', { reason: 'exception' });
      setError('Could not open Cashfree. Please check your connection and retry. If you already paid, check payment status.');
      setState('RECOVERY_AVAILABLE');
    }

    checkoutBusy.current = false;
  }, [gateway, session, inApp, statusUrl]);

  useEffect(() => {
    if (gateway && inApp === false && !autoStarted.current) {
      autoStarted.current = true;
      void startPayment();
    }
  }, [gateway, inApp, startPayment]);

  const isWaiting = state === 'VALIDATING' || state === 'WAITING_FOR_NATIVE_BRIDGE' || state === 'INITIALIZING_CASHFREE';

  return (
    <main className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-5 py-12 text-center">
      <div className="w-full max-w-sm rounded-2xl bg-white border border-gray-200 p-6 shadow-sm">
        <Lock className="mx-auto mb-3 h-7 w-7 text-emerald-600" />
        <h1 className="text-xl font-semibold text-gray-900">Secure Cashfree payment</h1>
        <p className="mt-2 text-sm text-gray-600">
          {inApp
            ? 'Complete payment in the secure browser window. If it did not open, tap the button below.'
            : 'Continue to Cashfree to choose your payment method.'}
        </p>

        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}

        {isWaiting && !error && (
          <p role="status" className="mt-4 flex items-center justify-center gap-2 text-sm text-gray-700">
            <Loader2 className="h-4 w-4 animate-spin" />
            {state === 'WAITING_FOR_NATIVE_BRIDGE' ? 'Opening secure browser…' : 'Loading gateway…'}
          </p>
        )}

        {inApp === false && gateway && (
          <button
            type="button"
            onClick={startPayment}
            disabled={state === 'CHECKOUT_INVOKED'}
            className="mt-5 w-full rounded-xl bg-gold-primary px-4 py-3 font-semibold text-ink disabled:opacity-60"
          >
            {state === 'CHECKOUT_INVOKED' ? 'Opening Cashfree…' : 'Continue to Cashfree'}
          </button>
        )}

        {slow && (
          <p role="status" className="mt-4 text-sm text-gray-600">
            Still waiting for the payment page. You can reload to reopen the same payment session, or check status if you already paid.
          </p>
        )}

        {((error && !gateway && inApp === false) || slow) && valid && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl border border-gray-300 px-5 py-3 text-sm font-semibold text-ink"
          >
            <RefreshCw className="h-4 w-4" />
            Reload payment page
          </button>
        )}

        {inApp && (state === 'HANDOFF_DISPATCHED' || state === 'RECOVERY_AVAILABLE') && (
          <button
            type="button"
            onClick={() => {
              handoffDispatched.current = false;
              void attemptNativeHandoff();
            }}
            className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gold-primary px-4 py-3 text-sm font-semibold text-ink"
          >
            <ExternalLink className="h-4 w-4" />
            Open payment in browser
          </button>
        )}

        {statusUrl && (
          <a href={statusUrl} className="mt-4 block text-sm font-medium text-gray-600 underline">
            Check payment status
          </a>
        )}

        <Link href="/" className="mt-3 block text-xs font-medium text-gray-500 hover:text-gray-700">
          Return to store
        </Link>

        <p className="mt-4 text-xs text-gray-500">Your order is confirmed only after payment verification.</p>
      </div>
    </main>
  );
}

export default function PayPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen grid place-items-center">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      }
    >
      <PayContent />
    </Suspense>
  );
}
