import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  isEmbeddedWebView,
  hasNativeBridge,
  waitForNativeBridge,
  dispatchOpenCheckout,
} from '../src/lib/nativeCheckoutBridge';

function setMockWindow(win: Record<string, any> | undefined) {
  (globalThis as any).window = win;
  if (win && typeof win.navigator === 'object') {
    Object.defineProperty(globalThis, 'navigator', {
      value: win.navigator,
      configurable: true,
    });
  }
}

describe('nativeCheckoutBridge', () => {
  const origWindow = (globalThis as any).window;
  const origNavigator = (globalThis as any).navigator;

  beforeEach(() => {
    setMockWindow({
      location: { origin: 'https://medoxatoz.com' },
      navigator: { userAgent: 'Mozilla/5.0 Chrome/128.0.0.0' },
    });
  });

  afterEach(() => {
    (globalThis as any).window = origWindow;
    Object.defineProperty(globalThis, 'navigator', {
      value: origNavigator,
      configurable: true,
    });
  });

  it('distinguishes external browser from embedded WebView', () => {
    assert.equal(isEmbeddedWebView(), false);
    assert.equal(hasNativeBridge(), false);
  });

  it('detects embedded WebView via MedoxApp/ userAgent', () => {
    setMockWindow({
      location: { origin: 'https://medoxatoz.com' },
      navigator: { userAgent: 'Mozilla/5.0 MedoxApp/1.0' },
    });
    assert.equal(isEmbeddedWebView(), true);
    assert.equal(hasNativeBridge(), false);
  });

  it('resolves immediately when native bridge is already available', async () => {
    setMockWindow({
      location: { origin: 'https://medoxatoz.com' },
      navigator: { userAgent: 'Mozilla/5.0 MedoxApp/1.0' },
      ReactNativeWebView: { postMessage: () => {} },
    });
    const ok = await waitForNativeBridge({ timeoutMs: 200, intervalMs: 10 });
    assert.equal(ok, true);
  });

  it('resolves true when native bridge is injected asynchronously', async () => {
    setTimeout(() => {
      (globalThis as any).window.ReactNativeWebView = { postMessage: () => {} };
    }, 35);
    const ok = await waitForNativeBridge({ timeoutMs: 300, intervalMs: 10 });
    assert.equal(ok, true);
  });

  it('resolves false on timeout when native bridge is unavailable', async () => {
    const ok = await waitForNativeBridge({ timeoutMs: 60, intervalMs: 15 });
    assert.equal(ok, false);
  });

  it('respects AbortSignal cancellation', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 20);
    const ok = await waitForNativeBridge({
      timeoutMs: 500,
      intervalMs: 10,
      signal: controller.signal,
    });
    assert.equal(ok, false);
  });

  it('dispatches valid open-checkout message and rejects cross-origin URLs', () => {
    const sent: string[] = [];
    setMockWindow({
      location: { origin: 'https://medoxatoz.com' },
      navigator: { userAgent: 'Mozilla/5.0 MedoxApp/1.0' },
      ReactNativeWebView: { postMessage: (msg: string) => sent.push(msg) },
    });

    const ok = dispatchOpenCheckout({
      url: 'https://medoxatoz.com/checkout/pay?session=abc&mode=sandbox&order=ord_1',
      cashfreeOrderId: 'ord_1',
    });
    assert.equal(ok, true);
    assert.equal(sent.length, 1);
    assert.deepEqual(JSON.parse(sent[0]), {
      type: 'open-checkout',
      payload: {
        url: 'https://medoxatoz.com/checkout/pay?session=abc&mode=sandbox&order=ord_1',
        cashfreeOrderId: 'ord_1',
      },
    });

    const blocked = dispatchOpenCheckout({
      url: 'https://evil.example.com/checkout/pay?session=abc',
      cashfreeOrderId: 'ord_1',
    });
    assert.equal(blocked, false);
    assert.equal(sent.length, 1);
  });

  it('returns false when postMessage throws', () => {
    setMockWindow({
      location: { origin: 'https://medoxatoz.com' },
      navigator: { userAgent: 'Mozilla/5.0 MedoxApp/1.0' },
      ReactNativeWebView: {
        postMessage: () => {
          throw new Error('bridge error');
        },
      },
    });
    const ok = dispatchOpenCheckout({
      url: 'https://medoxatoz.com/checkout/pay?session=abc&mode=sandbox&order=ord_1',
      cashfreeOrderId: 'ord_1',
    });
    assert.equal(ok, false);
  });
});
