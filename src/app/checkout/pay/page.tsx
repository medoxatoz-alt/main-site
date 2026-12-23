'use client';

import { useEffect, useRef, useState, Suspense, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import type { load } from '@cashfreepayments/cashfree-js';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  CreditCard,
  Lock,
  RefreshCw,
  ShieldCheck,
  WifiOff,
  XCircle,
} from 'lucide-react';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import {
  dispatchOpenCheckout,
  isEmbeddedWebView,
  logCheckoutDiagnostic,
  waitForNativeBridge,
} from '@/lib/nativeCheckoutBridge';

type Gateway = NonNullable<Awaited<ReturnType<typeof load>>>;

type PaymentUIState =
  | 'PREPARING'
  | 'OPENING'
  | 'AWAITING_PAYMENT'
  | 'VERIFYING'
  | 'PENDING'
  | 'FULFILLMENT_PENDING'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'SUCCESS'
  | 'CANCELLED'
  | 'FAILED'
  | 'EXPIRED'
  | 'OFFLINE';

const STATE_COPY: Record<
  PaymentUIState,
  { title: string; subtitle: string; badge: string }
> = {
  PREPARING: {
    title: 'Preparing secure payment',
    subtitle: 'Setting up your encrypted Cashfree session…',
    badge: 'Preparing',
  },
  OPENING: {
    title: 'Opening payment window',
    subtitle: 'Launching your secure payment browser…',
    badge: 'Opening',
  },
  AWAITING_PAYMENT: {
    title: 'Complete your payment',
    subtitle: "Your secure payment window is ready. We'll update your order once payment is confirmed.",
    badge: 'Awaiting payment',
  },
  VERIFYING: {
    title: 'Verifying transaction',
    subtitle: 'Confirming your payment status with Cashfree…',
    badge: 'Verifying',
  },
  PENDING: {
    title: 'Payment pending',
    subtitle: 'Confirmation is still being processed. Please do not pay again.',
    badge: 'Pending',
  },
  FULFILLMENT_PENDING: {
    title: 'Payment received',
    subtitle: "Payment received. We're confirming your order.",
    badge: 'Confirming order',
  },
  REFUND_PENDING: {
    title: 'Refund processing',
    subtitle: 'Unable to fulfill order — refund initiated and awaiting confirmation.',
    badge: 'Refund initiated',
  },
  REFUNDED: {
    title: 'Refund completed',
    subtitle: 'Unable to fulfill order — your payment has been refunded in full.',
    badge: 'Refunded',
  },
  SUCCESS: {
    title: 'Payment successful',
    subtitle: 'Your order has been confirmed. Thank you for shopping with MedoxAtoZ.',
    badge: 'Confirmed',
  },
  CANCELLED: {
    title: 'Payment cancelled',
    subtitle: 'No amount was charged. You can continue to payment or return to checkout.',
    badge: 'Cancelled',
  },
  FAILED: {
    title: 'Payment unsuccessful',
    subtitle: 'The payment could not be completed. Please try again.',
    badge: 'Failed',
  },
  EXPIRED: {
    title: 'Payment session expired',
    subtitle: 'This payment session has expired. Return to checkout to start a fresh one.',
    badge: 'Expired',
  },
  OFFLINE: {
    title: 'Network unavailable',
    subtitle: 'Check your internet connection and tap Check payment status.',
    badge: 'Offline',
  },
};

function formatINR(raw: string | null): string | null {
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function PayContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const payUrlParam = params.get('pay_url');
  const linkUrl = params.get('link');
  const session = params.get('session');
  const mode = params.get('mode');
  const order = params.get('order');
  const [serverAmount, setServerAmount] = useState<string | null>(null);
  const formattedAmount = formatINR(serverAmount);

  const validPayUrl = Boolean(payUrlParam && /^https:\/\/pay\.medoxatoz\.com\/c\/[A-Za-z0-9_-]{32,128}$/.test(payUrlParam));
  const validLink = Boolean(linkUrl && /^https:\/\/([a-z0-9-]+\.)?cashfree\.com\//i.test(linkUrl));
  const validSession = Boolean(session && session.length <= 512 && (mode === 'production' || mode === 'sandbox'));
  const valid = validPayUrl || validLink || validSession;

  const [uiState, setUiState] = useState<PaymentUIState>('PREPARING');
  const [inApp, setInApp] = useState<boolean | null>(null);
  const [gateway, setGateway] = useState<Gateway | null>(null);
  const [showRecoveryAction, setShowRecoveryAction] = useState(false);
  const [confirmedOrderIds, setConfirmedOrderIds] = useState<string[]>([]);

  useEffect(() => {
    if (!user || !order || !/^[A-Za-z0-9_-]{1,64}$/.test(order)) return;
    let active = true;
    api.get(`/payments/cashfree/summary/${encodeURIComponent(order)}`)
      .then((res) => {
        if (active && res.data?.totalAmount != null) {
          setServerAmount(String(res.data.totalAmount));
        }
      })
      .catch(() => { /* Keep amount hidden if unauthenticated or unavailable */ });
    return () => { active = false; };
  }, [user, order]);

  const handoffDispatched = useRef(false);
  const checkoutBusy = useRef(false);
  const autoStarted = useRef(false);
  const verifyInFlight = useRef(false);

  const statusUrl =
    order && /^[A-Za-z0-9_-]{1,64}$/.test(order)
      ? `/checkout/status?cashfree_order_id=${encodeURIComponent(order)}`
      : null;

  const verifyOrderStatus = useCallback(async () => {
    if (!order || verifyInFlight.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setUiState('OFFLINE');
      return;
    }
    verifyInFlight.current = true;
    setUiState('VERIFYING');
    try {
      const { data } = await api.post('/payments/cashfree/verify', { cashfree_order_id: order }, { timeout: 12000 });
      if (data?.success) {
        if (user?.uid) {
          try { sessionStorage.removeItem('medox_checkout_attempt_' + user.uid); } catch { /* storage unavailable */ }
        }
        if (Array.isArray(data.orderIds)) setConfirmedOrderIds(data.orderIds);
        window.dispatchEvent(new Event('cart-updated'));
        setUiState('SUCCESS');
      } else if (data?.status === 'FULFILLMENT_PENDING') {
        setUiState('FULFILLMENT_PENDING');
      } else if (data?.status === 'FAILED') {
        setUiState('FAILED');
      } else {
        setUiState('PENDING');
      }
    } catch (err: any) {
      const status = err?.response?.status;
      const detail = err?.response?.data;
      if (status === 401) {
        router.push(`/signin?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      if (detail?.status === 'FAILED') {
        setUiState(String(detail?.message || '').toLowerCase().includes('expired') ? 'EXPIRED' : 'FAILED');
      } else if (detail?.status === 'REFUND_PENDING') {
        setUiState('REFUND_PENDING');
      } else if (detail?.status === 'REFUNDED') {
        setUiState('REFUNDED');
      } else if (detail?.status === 'FULFILLMENT_PENDING') {
        setUiState('FULFILLMENT_PENDING');
      } else if (status === 400) {
        setUiState('EXPIRED');
      } else {
        setUiState('PENDING');
      }
    } finally {
      verifyInFlight.current = false;
    }
  }, [order, user?.uid, router]);

  const attemptNativeHandoff = useCallback(async (signal?: AbortSignal) => {
    if (!valid || handoffDispatched.current) return;
    setUiState('OPENING');

    const available = await waitForNativeBridge({ signal });
    if (signal?.aborted) return;

    if (!available) {
      setShowRecoveryAction(true);
      setUiState('AWAITING_PAYMENT');
      return;
    }

    logCheckoutDiagnostic('NATIVE_BRIDGE_AVAILABLE');
    const targetUrl = validPayUrl && payUrlParam ? payUrlParam : validLink && linkUrl ? linkUrl : window.location.href;
    const dispatched = dispatchOpenCheckout({
      url: targetUrl,
      cashfreeOrderId: order,
    });

    if (dispatched) {
      handoffDispatched.current = true;
      logCheckoutDiagnostic('CHECKOUT_MESSAGE_DISPATCHED');
    } else {
      setShowRecoveryAction(true);
    }
    setUiState('AWAITING_PAYMENT');
  }, [valid, validPayUrl, payUrlParam, validLink, linkUrl, order]);

  // Network connectivity listener
  useEffect(() => {
    const onOffline = () => setUiState('OFFLINE');
    const onOnline = () => {
      setUiState((prev) => (prev === 'OFFLINE' ? 'AWAITING_PAYMENT' : prev));
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  // Reveal manual reopen control quietly after 4s of waiting
  useEffect(() => {
    if (uiState !== 'AWAITING_PAYMENT' || showRecoveryAction) return;
    const t = setTimeout(() => setShowRecoveryAction(true), 4000);
    return () => clearTimeout(t);
  }, [uiState, showRecoveryAction]);

  // Automatically check status when returning to the app/tab after handoff.
  // Delay slightly in WebView so medox-app's AppState navigation to /checkout/status
  // isn't raced or aborted mid-flight.
  useEffect(() => {
    if (!inApp || !order) return;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const onReturn = () => {
      if (document.visibilityState === 'visible' && handoffDispatched.current && uiState !== 'SUCCESS') {
        if (fallbackTimer) clearTimeout(fallbackTimer);
        fallbackTimer = setTimeout(() => {
          void verifyOrderStatus();
        }, 1500);
      }
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [inApp, order, uiState, verifyOrderStatus]);

  // Initial environment detection & handoff
  useEffect(() => {
    logCheckoutDiagnostic('CHECKOUT_PAGE_LOADED', { valid });
    if (!valid) {
      setUiState('EXPIRED');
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
    if (validLink && linkUrl) {
      window.location.assign(linkUrl);
      return;
    }
    setUiState('PREPARING');
  }, [valid, validLink, linkUrl, attemptNativeHandoff]);

  // Load Cashfree JS SDK only in external browser when using PG_ORDER session
  useEffect(() => {
    if (inApp !== false || !validSession) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) setUiState('FAILED');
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
          setUiState('AWAITING_PAYMENT');
        }
      })
      .catch(() => {
        if (!cancelled) {
          logCheckoutDiagnostic('CASHFREE_CHECKOUT_ERROR', { stage: 'sdk_load' });
          setUiState('FAILED');
        }
      })
      .finally(() => clearTimeout(timer));

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [validSession, mode, inApp]);

  const startWebCheckout = useCallback(async () => {
    if (!gateway || !session || checkoutBusy.current || inApp !== false || isEmbeddedWebView()) {
      return;
    }
    checkoutBusy.current = true;
    setUiState('OPENING');
    logCheckoutDiagnostic('CASHFREE_CHECKOUT_INVOKED');

    try {
      const result = await gateway.checkout({ paymentSessionId: session, redirectTarget: '_self' });
      if (result?.error) {
        logCheckoutDiagnostic('CASHFREE_CHECKOUT_ERROR');
        setUiState('FAILED');
      } else if (result?.redirect) {
        return;
      } else if (result?.paymentDetails && statusUrl) {
        window.location.assign(statusUrl);
        return;
      } else {
        setUiState('AWAITING_PAYMENT');
      }
    } catch {
      logCheckoutDiagnostic('CASHFREE_CHECKOUT_ERROR');
      setUiState('FAILED');
    }
    checkoutBusy.current = false;
  }, [gateway, session, inApp, statusUrl]);

  useEffect(() => {
    if (gateway && inApp === false && !autoStarted.current) {
      autoStarted.current = true;
      void startWebCheckout();
    }
  }, [gateway, inApp, startWebCheckout]);

  const copy = STATE_COPY[uiState];
  const isTerminalError = uiState === 'FAILED' || uiState === 'EXPIRED' || uiState === 'CANCELLED';

  return (
    <main className="min-h-[100dvh] bg-[#faf9f6] text-ink flex flex-col pt-safe pb-safe">
      {/* Top Bar */}
      <header className="h-14 px-4 flex items-center justify-between max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={() => router.back()}
          aria-label="Back to checkout"
          className="w-9 h-9 rounded-full grid place-items-center text-ink/70 hover:bg-black/5 transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <span className="text-[15px] font-semibold tracking-tight text-ink">Secure checkout</span>
        <span className="w-9 h-9 grid place-items-center text-ink/50" aria-hidden>
          <ShieldCheck className="w-5 h-5" />
        </span>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex flex-col justify-center px-5 py-6 max-w-md w-full mx-auto">
        {/* Animated Status Emblem */}
        <div className="mx-auto mb-6 relative w-20 h-20 grid place-items-center">
          {(uiState === 'PREPARING' || uiState === 'OPENING' || uiState === 'AWAITING_PAYMENT' || uiState === 'VERIFYING') && (
            <span
              aria-hidden
              className="absolute inset-0 rounded-full border-2 border-gold-primary/25 border-t-gold-primary motion-safe:animate-spin"
              style={{ animationDuration: '2.4s' }}
            />
          )}
          <div
            className={`w-16 h-16 rounded-full grid place-items-center transition-colors duration-300 ${
              uiState === 'SUCCESS'
                ? 'bg-emerald-50 text-emerald-600'
                : isTerminalError
                  ? 'bg-red-50 text-red-600'
                  : uiState === 'OFFLINE'
                    ? 'bg-gray-100 text-gray-600'
                    : 'bg-gold-light text-gold-ink'
            }`}
          >
            {uiState === 'SUCCESS' ? (
              <CheckCircle2 className="w-7 h-7" />
            ) : isTerminalError ? (
              <XCircle className="w-7 h-7" />
            ) : uiState === 'OFFLINE' ? (
              <WifiOff className="w-7 h-7" />
            ) : (
              <CreditCard className="w-7 h-7" />
            )}
          </div>
        </div>

        <h1 className="text-center text-[22px] font-semibold tracking-tight text-ink">{copy.title}</h1>
        <p className="mt-2 text-center text-[13.5px] leading-relaxed text-text-muted max-w-xs mx-auto">
          {copy.subtitle}
        </p>

        {/* Payable Amount & Session Card */}
        <section className="mt-7 rounded-2xl bg-white border border-line p-5">
          {formattedAmount && (
            <div className="text-center pb-4 border-b border-line">
              <div className="text-[12px] font-medium text-text-muted">Total payable</div>
              <div className="mt-1 text-[28px] font-bold tracking-tight text-ink tabular-nums">
                {formattedAmount}
              </div>
            </div>
          )}

          <div className={`${formattedAmount ? 'pt-3.5' : ''} flex items-center justify-between text-[12.5px]`}>
            <span className="inline-flex items-center gap-1.5 font-medium text-gold-ink">
              <span className={`w-2 h-2 rounded-full ${uiState === 'SUCCESS' ? 'bg-emerald-500' : 'bg-gold-primary'}`} />
              {copy.badge}
            </span>
            <span className="text-text-muted">
              {confirmedOrderIds.length > 0
                ? `Orders: ${confirmedOrderIds.length}`
                : order
                  ? `Ref: ${order.slice(-8)}`
                  : 'Secure session'}
            </span>
          </div>
        </section>

        {/* 3-Step Lifecycle Checklist */}
        <ul className="mt-5 space-y-2.5 px-1 text-[13px]">
          <li className="flex items-center gap-2.5 text-ink">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Order details confirmed</span>
          </li>
          <li className="flex items-center gap-2.5 text-ink">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Secure payment session created</span>
          </li>
          <li className="flex items-center gap-2.5 text-ink">
            {uiState === 'SUCCESS' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <span className="w-4 h-4 rounded-full border-2 border-gold-primary/60 border-t-gold-primary motion-safe:animate-spin shrink-0" />
            )}
            <span className={uiState === 'SUCCESS' ? 'font-medium text-emerald-700' : 'text-text-muted'}>
              {uiState === 'SUCCESS' ? 'Payment confirmed' : 'Waiting for payment confirmation'}
            </span>
          </li>
        </ul>

        {/* Context-Aware Actions */}
        <div className="mt-7 space-y-3">
          {uiState === 'SUCCESS' ? (
            <>
              <Link
                href="/account/orders"
                className="w-full h-12 rounded-2xl bg-gold-primary hover:bg-gold-hover text-ink font-semibold text-[15px] flex items-center justify-center transition-colors"
              >
                Track order
              </Link>
              <Link
                href="/"
                className="w-full h-11 rounded-2xl border border-line bg-white hover:bg-gray-50 text-ink font-medium text-[14px] flex items-center justify-center transition-colors"
              >
                Continue shopping
              </Link>
            </>
          ) : isTerminalError ? (
            <Link
              href="/"
              className="w-full h-12 rounded-2xl bg-gold-primary hover:bg-gold-hover text-ink font-semibold text-[15px] flex items-center justify-center transition-colors"
            >
              Return to checkout
            </Link>
          ) : inApp ? (
            showRecoveryAction && (
              <button
                type="button"
                onClick={() => {
                  handoffDispatched.current = false;
                  void attemptNativeHandoff();
                }}
                disabled={uiState === 'OPENING' || uiState === 'VERIFYING'}
                className="w-full h-12 rounded-2xl bg-gold-primary hover:bg-gold-hover disabled:opacity-60 text-ink font-semibold text-[15px] flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Continue to payment</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            )
          ) : gateway ? (
            <button
              type="button"
              onClick={startWebCheckout}
              disabled={uiState === 'OPENING'}
              className="w-full h-12 rounded-2xl bg-gold-primary hover:bg-gold-hover disabled:opacity-60 text-ink font-semibold text-[15px] flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>{uiState === 'OPENING' ? 'Opening Cashfree…' : 'Continue to payment'}</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
          ) : null}

          {order && uiState !== 'SUCCESS' && (
            <button
              type="button"
              onClick={() => void verifyOrderStatus()}
              disabled={uiState === 'VERIFYING'}
              className="w-full h-10 text-[13px] font-medium text-text-muted hover:text-ink flex items-center justify-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${uiState === 'VERIFYING' ? 'motion-safe:animate-spin' : ''}`} />
              <span>Check payment status</span>
            </button>
          )}
        </div>
      </div>

      {/* Footer */}
      <footer className="py-5 px-4 border-t border-line/70 text-center">
        <p className="inline-flex items-center gap-1.5 text-[12px] text-text-muted">
          <Lock className="w-3.5 h-3.5" />
          <span>Encrypted payments powered by Cashfree</span>
        </p>
      </footer>
    </main>
  );
}

export default function PayPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-[#faf9f6] grid place-items-center">
          <span className="w-8 h-8 rounded-full border-2 border-gold-primary/30 border-t-gold-primary animate-spin" />
        </div>
      }
    >
      <PayContent />
    </Suspense>
  );
}
