/**
 * Website-side abstraction for communicating with the MedoxAtoZ native WebView
 * wrapper (`medox-app`) without requiring native app changes.
 *
 * Limitation: `react-native-webview` injects `window.ReactNativeWebView`
 * asynchronously on Android and exposes no readiness event. We therefore use a
 * bounded, cancellable wait before falling back to explicit user recovery.
 */

export type CheckoutDiagnosticStage =
  | 'PAYMENT_REQUEST_STARTED'
  | 'PAYMENT_SESSION_CREATED'
  | 'NATIVE_APP_DETECTED'
  | 'CHECKOUT_PAGE_LOADED'
  | 'NATIVE_BRIDGE_AVAILABLE'
  | 'CHECKOUT_MESSAGE_DISPATCHED'
  | 'EXTERNAL_BROWSER_PAGE_LOADED'
  | 'CASHFREE_SDK_LOADED'
  | 'CASHFREE_CHECKOUT_INVOKED'
  | 'CASHFREE_CHECKOUT_ERROR';

export interface OpenCheckoutPayload {
  url: string;
  cashfreeOrderId: string | null;
}

const DEFAULT_BRIDGE_WAIT_MS = 1500;
const DEFAULT_BRIDGE_POLL_MS = 50;

export function logCheckoutDiagnostic(
  stage: CheckoutDiagnosticStage,
  detail?: Record<string, string | number | boolean | null | undefined>,
): void {
  if (process.env.NODE_ENV !== 'development') return;
  if (detail) {
    console.info(`[MedoxCheckout] ${stage}`, detail);
  } else {
    console.info(`[MedoxCheckout] ${stage}`);
  }
}

export function isEmbeddedWebView(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).ReactNativeWebView) || navigator.userAgent.includes('MedoxApp/');
}

export function hasNativeBridge(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as any).ReactNativeWebView?.postMessage === 'function';
}

export function waitForNativeBridge(options?: {
  timeoutMs?: number;
  intervalMs?: number;
  signal?: AbortSignal;
}): Promise<boolean> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_BRIDGE_WAIT_MS;
  const intervalMs = options?.intervalMs ?? DEFAULT_BRIDGE_POLL_MS;
  const signal = options?.signal;

  if (hasNativeBridge()) return Promise.resolve(true);
  if (signal?.aborted) return Promise.resolve(false);

  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs;
    const timer = setInterval(() => {
      if (signal?.aborted) {
        clearInterval(timer);
        resolve(false);
        return;
      }
      if (hasNativeBridge()) {
        clearInterval(timer);
        resolve(true);
        return;
      }
      if (Date.now() >= deadline) {
        clearInterval(timer);
        resolve(false);
      }
    }, intervalMs);

    signal?.addEventListener(
      'abort',
      () => {
        clearInterval(timer);
        resolve(false);
      },
      { once: true },
    );
  });
}

/**
 * Dispatches the exact `open-checkout` message contract expected by `medox-app`.
 * Returns `true` only if `postMessage` was invoked without throwing.
 */
export function dispatchOpenCheckout(payload: OpenCheckoutPayload): boolean {
  if (!hasNativeBridge()) return false;
  try {
    const parsed = new URL(payload.url, window.location.origin);
    const isSameOriginPay =
      parsed.origin === window.location.origin && parsed.pathname.startsWith('/checkout/pay');
    const isBrandedPayOrigin =
      parsed.protocol === 'https:' &&
      parsed.hostname === 'pay.medoxatoz.com' &&
      parsed.pathname.startsWith('/c/');
    const isCashfreeHosted =
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'payments.cashfree.com' || parsed.hostname.endsWith('.cashfree.com'));
    if (!isSameOriginPay && !isBrandedPayOrigin && !isCashfreeHosted) {
      return false;
    }
    (window as any).ReactNativeWebView.postMessage(
      JSON.stringify({
        type: 'open-checkout',
        payload: {
          url: parsed.toString(),
          cashfreeOrderId: payload.cashfreeOrderId,
        },
      }),
    );
    return true;
  } catch {
    return false;
  }
}
