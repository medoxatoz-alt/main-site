'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import api from '@/lib/api';
import { dispatchOpenCheckout, isEmbeddedWebView, logCheckoutDiagnostic, waitForNativeBridge } from '@/lib/nativeCheckoutBridge';
import toast from 'react-hot-toast';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Loader2, MapPin, Lock, X, Plus, Phone, Tag, Check, Sparkles, ChevronRight, Percent } from 'lucide-react';
import PhoneVerification from '@/components/PhoneVerification';
import { lockScroll, unlockScroll } from '@/components/ui/Sheet';
import { useGeolocatedAddress } from '@/hooks/useGeolocatedAddress';

// The server independently verifies the full checkout fingerprint. This
// client fingerprint only selects a stored retry key on older mobile browsers.
async function checkoutFingerprint(payload: unknown): Promise<string> {
  const text = JSON.stringify(payload);
  if (globalThis.crypto?.subtle) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
  }
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ text.charCodeAt(i);
  }
  return 'local-' + (a >>> 0).toString(16) + '-' + (b >>> 0).toString(16);
}

function checkoutRequestUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues !== 'function') throw new Error('Secure checkout is unavailable on this browser.');
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

// Resolves a cart line's price against the matching variant when the line
// has a variantId, falling back to the product's flat price otherwise --
// unchanged from before variants existed for lines with no variantId.
function resolveLinePrice(p: any, item: { variantId?: string }): number {
  const variant = item.variantId ? (p.variants || []).find((v: any) => v.id === item.variantId) : undefined;
  if (variant) return Number(variant.price) || 0;
  return typeof p.price === 'string' ? parseFloat(p.price.replace(/,/g, '')) : Number(p.price) || 0;
}

export default function CheckoutModal({ isOpen, onClose, buyNowItem }: { isOpen: boolean; onClose: () => void; buyNowItem?: { productId: string, quantity: number, variantId?: string } | null }) {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [cartItems, setCartItems] = useState<any[]>([]);
  const [productDetails, setProductDetails] = useState<Record<string, any>>({});
  const [addresses, setAddresses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkoutLoadError, setCheckoutLoadError] = useState('');
  const loadController = useRef<AbortController | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const savedAddressRef = useRef('');
  const [paymentMethod] = useState<'CASHFREE'>('CASHFREE');
  const [useNewAddress, setUseNewAddress] = useState(false);
  const [showAddressSelector, setShowAddressSelector] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [priceChangeNotice, setPriceChangeNotice] = useState<number | null>(null);
  const [pincodeLoading, setPincodeLoading] = useState(false);
  const { detect: detectLocation, detecting: detectingLoc } = useGeolocatedAddress({ onError: (msg) => toast.error(msg) });
  // Synchronous re-entrancy guard for the Pay button -- `placingOrder` state
  // only disables the button after a re-render, which leaves a window where
  // two rapid clicks/taps could both start a checkout (two separate Cashfree
  // sessions) before React commits. A ref is checked/set immediately, with
  // no such gap.
  const submittingRef = useRef(false);
  const checkoutAttempt = useRef<{ fingerprint: string; id: string } | null>(null);

  // Coupon States
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    description: string;
    discountType: 'PERCENTAGE' | 'FLAT';
    discountValue: number;
    discountAmount: number;
  } | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);
  const [availableCoupons, setAvailableCoupons] = useState<any[]>([]);
  const [showAvailableCoupons, setShowAvailableCoupons] = useState(false);
  const [loadingCoupons, setLoadingCoupons] = useState(false);
  const cartSnapshot = useRef('');
  cartSnapshot.current = JSON.stringify(cartItems);
  useEffect(() => { setAppliedCoupon(null); setCouponCodeInput(''); }, [cartItems]);

  const [shipping, setShipping] = useState<{
    id?: string;
    fullName: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
  }>({
    fullName: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    pincode: ''
  });

  // Auto-fetch City and State from Pincode (debounced, and ignores stale responses
  // if the pincode changes again before the request resolves)
  useEffect(() => {
    const pin = shipping.pincode?.replace(/\D/g, '');
    if (!useNewAddress || pin?.length !== 6) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setPincodeLoading(true);
      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`);
        const data = await res.json();
        if (cancelled) return;
        if (data && data[0]?.Status === 'Success') {
          const postOffice = data[0].PostOffice[0];
          setShipping(prev => ({
            ...prev,
            city: postOffice.District || postOffice.Block || prev.city,
            state: postOffice.State || prev.state
          }));
        } else {
          toast.error('Invalid Pincode entered');
        }
      } catch (err) {
        if (!cancelled) console.error('Failed to fetch pincode data', err);
      } finally {
        if (!cancelled) setPincodeLoading(false);
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [shipping.pincode, useNewAddress]);

  const autoFillCheckoutLocation = async () => {
    try {
      const parsed = await detectLocation();
      setShipping(prev => ({
        ...prev,
        address: parsed.streetAddress || prev.address,
        city: parsed.city || prev.city,
        state: parsed.state || prev.state,
        pincode: parsed.pincode || prev.pincode
      }));
      toast.success('Location fields autofilled!');
    } catch {
      // error toast already shown by the hook
    }
  };


  useEffect(() => {
    if (isOpen) {
      if (!authLoading && !user) {
        router.push('/signin');
      } else if (user) {
        setShipping(s => ({ ...s, email: user.email }));
      }
      // Every fresh open re-fetches (see the effect below) -- show the
      // loading skeleton again rather than a stale render of whatever was
      // last on screen before this same modal instance was closed.
      setLoading(true);
    } else {
      // This component stays mounted (isOpen just toggles what it renders),
      // so without this, closing mid-request left `placingOrder` stuck
      // `true` forever -- reopening checkout later showed the Pay button
      // permanently disabled/spinning even though no request was actually
      // in flight anymore.
      submittingRef.current = false;
      setPlacingOrder(false);
      setAppliedCoupon(null);
      setCouponCodeInput('');
      setShowAvailableCoupons(false);
    }
  }, [isOpen, user, authLoading, router]);

  useEffect(() => {
    if (!isOpen) return;
    lockScroll();
    return unlockScroll;
  }, [isOpen]);

  // Fetch available public coupons when modal opens
  useEffect(() => {
    if (isOpen && user) {
      setLoadingCoupons(true);
      api.get('/coupons/available')
        .then(res => setAvailableCoupons(res.data || []))
        .catch(err => console.error('Failed to load available coupons', err))
        .finally(() => setLoadingCoupons(false));
    }
  }, [isOpen, user]);

  const fetchData = useCallback(async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const { signal } = controller;
    setLoading(true);
    setCheckoutLoadError('');
    try {
      const [cartRes, addrRes] = await Promise.all([
        buyNowItem ? Promise.resolve({ data: [buyNowItem] }) : api.get('/cart', { signal, timeout: 15000 }),
        api.get('/user/addresses', { signal, timeout: 15000 }),
      ]);
      const items = cartRes.data;
      if (!Array.isArray(items) || !Array.isArray(addrRes.data)) throw new Error('Invalid checkout response');
      if (!items.length) {
        toast('Your cart is empty');
        closeRef.current();
        return;
      }
      const ids: string[] = Array.from(new Set<string>(items.map((i: any) => i.productId)));
      const batches = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => ids.slice(i * 50, (i + 1) * 50));
      const products = await Promise.all(batches.map(batch =>
        api.post('/products/bulk', { ids: batch }, { signal, timeout: 15000 }).then(r => r.data)
      ));
      if (signal.aborted) return;
      const details: Record<string, any> = {};
      for (const product of products.flat()) if (product?.id) details[product.id] = product;
      setCartItems(items);
      setProductDetails(details);
      setAddresses(addrRes.data);
      if (ids.some(id => !details[id])) {
        setCheckoutLoadError('Some items are unavailable. Review your cart before paying.');
      }
      const savedAddresses = addrRes.data;
      if (savedAddresses.length > 0) {
        const address = savedAddresses.find((a: any) => a.isDefault) || savedAddresses[0];
        setShipping(prev => ({ ...prev, ...address }));
        setUseNewAddress(false);
      } else {
        setUseNewAddress(true);
        setShipping(prev => ({ ...prev, fullName: prev.fullName || user?.name || '' }));
      }
    } catch {
      if (!signal.aborted) setCheckoutLoadError('Could not load checkout details. Please try again.');
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [user?.uid, user?.name, buyNowItem?.productId, buyNowItem?.quantity, buyNowItem?.variantId]);

  useEffect(() => {
    if (user && isOpen) void fetchData();
    return () => { loadController.current?.abort(); };
  }, [user?.uid, isOpen, fetchData]);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();

    if (submittingRef.current || loading || checkoutLoadError || validatingCoupon) return;

    if (!shipping.fullName?.trim() || !shipping.phone?.trim() || !shipping.address?.trim() || !shipping.city?.trim() || !shipping.state?.trim() || !shipping.pincode?.trim()) {
      toast.error('Please fill in all shipping details.');
      return;
    }

    if (shipping.phone.replace(/\D/g, '').length !== 10) {
      toast.error('Please enter a valid 10-digit phone number.');
      return;
    }

    if (!/^\d{6}$/.test(shipping.pincode.trim())) {
      toast.error('Please enter a valid 6-digit Pincode.');
      return;
    }

    submittingRef.current = true;
    setPlacingOrder(true);

    try {
      // Saving an address should never delay payment creation.
      if (useNewAddress && shipping.address.trim() !== '') {
        const addressKey = JSON.stringify(shipping);
        if (savedAddressRef.current !== addressKey) {
          savedAddressRef.current = addressKey;
          void api.post('/user/addresses', shipping).catch(() => {
            if (savedAddressRef.current === addressKey) savedAddressRef.current = '';
          });
        }
      }

      const payload = {
        cartItems: cartItems.map(i => ({ productId: i.productId, quantity: i.quantity, variantId: i.variantId })),
        shippingDetails: shipping,
        couponCode: appliedCoupon?.code || undefined,
        cartMode: buyNowItem ? 'buy_now' : 'cart',
      };

      if (paymentMethod === 'CASHFREE') {
        const fingerprint = await checkoutFingerprint(payload);
        const storageKey = 'medox_checkout_attempt_' + user?.uid;
        if (checkoutAttempt.current?.fingerprint !== fingerprint) {
          let saved: { fingerprint: string; id: string } | null = null;
          try { saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null'); } catch { /* storage unavailable */ }
          checkoutAttempt.current = saved?.fingerprint === fingerprint && typeof saved.id === 'string' ? saved : { fingerprint, id: checkoutRequestUuid() };
          try { sessionStorage.setItem(storageKey, JSON.stringify(checkoutAttempt.current)); } catch { /* memory fallback */ }
        }
        logCheckoutDiagnostic('PAYMENT_REQUEST_STARTED');
        const { data } = await api.post('/payments/cashfree/create-order', { ...payload, checkoutRequestId: checkoutAttempt.current.id });
        logCheckoutDiagnostic('PAYMENT_SESSION_CREATED', { env: data.environment || 'SANDBOX' });

        if (Math.abs(Number(data.finalAmount) - totalAmount) > 0.01 && priceChangeNotice !== Number(data.finalAmount)) {
          setPriceChangeNotice(Number(data.finalAmount));
          toast(`Confirmed checkout total is ₹${Number(data.finalAmount).toLocaleString('en-IN')}. Tap Pay again to continue.`);
          submittingRef.current = false;
          setPlacingOrder(false);
          return;
        }
        setPriceChangeNotice(null);
        if (isEmbeddedWebView()) {
          logCheckoutDiagnostic('NATIVE_APP_DETECTED');
          if (data.pay_url) {
            const payUrl = `/checkout/pay?pay_url=${encodeURIComponent(data.pay_url)}&order=${encodeURIComponent(data.cashfree_order_id)}&amount=${encodeURIComponent(String(data.finalAmount ?? totalAmount))}`;
            router.replace(payUrl);
            return;
          }
          if (data.payment_session_id) {
            const payUrl = `/checkout/pay?session=${encodeURIComponent(data.payment_session_id)}&mode=${data.environment === 'PRODUCTION' ? 'production' : 'sandbox'}&order=${encodeURIComponent(data.cashfree_order_id)}&amount=${encodeURIComponent(String(data.finalAmount ?? totalAmount))}`;
            router.replace(payUrl);
            return;
          }
        }
        if (!data.payment_session_id) {
          throw new Error('Failed to create Cashfree session');
        }

        // Use the environment of the server-created session.
        const { load } = await import('@cashfreepayments/cashfree-js');
        const cashfree = await load({ mode: data.environment === 'PRODUCTION' ? 'production' : 'sandbox' });
        if (!cashfree) throw new Error('Payment gateway could not be loaded.');

        // Open Cashfree Drop-in Checkout
        const checkoutOptions = {
          paymentSessionId: data.payment_session_id,
          redirectTarget: '_self',
        };

        const result: any = await cashfree.checkout(checkoutOptions);
        {
          if (result?.error) {
            router.push('/checkout/status?cashfree_order_id=' + encodeURIComponent(data.cashfree_order_id));
          } else if (result?.redirect) {
            // Handled by Cashfree SDK natively
          } else if (result?.paymentDetails) {
            // Because redirectTarget is '_self', the browser should automatically
            // redirect to our return_url (/checkout/status) upon success.
            router.push('/checkout/status?cashfree_order_id=' + encodeURIComponent(data.cashfree_order_id));
          }
          else { toast.error('Payment status is not confirmed yet. Check your orders before retrying.'); submittingRef.current = false; setPlacingOrder(false); }
        }
      }

    } catch (err: any) {
      if (err.response?.status === 401) {
        toast.error('Your session expired. Please sign in again to continue.');
        submittingRef.current = false;
        setPlacingOrder(false);
        onClose();
        router.push('/signin');
        return;
      }
      const orderId = err.response?.data?.cashfree_order_id;
      if (orderId && err.response?.status === 409 && ['Payment already confirmed.', 'Check your payment status.'].includes(err.response?.data?.error)) {
        checkoutAttempt.current = null;
        router.push('/checkout/status?cashfree_order_id=' + encodeURIComponent(orderId)); return;
      }
      const msg = err.response?.data?.error || err.message || 'Something went wrong. Please try again.';
      toast.error(msg);
      submittingRef.current = false;
      setPlacingOrder(false);
    }
  };

  const subtotal = useMemo(() => {
    return cartItems.reduce((acc, item) => {
      const p = productDetails[item.productId];
      if (!p) return acc;
      return acc + (resolveLinePrice(p, item) * item.quantity);
    }, 0);
  }, [cartItems, productDetails]);

  const discountAmount = useMemo(() => {
    if (!appliedCoupon) return 0;
    return Math.min(appliedCoupon.discountAmount, subtotal);
  }, [appliedCoupon, subtotal]);

  const totalAmount = useMemo(() => {
    return Math.max(0, subtotal - discountAmount);
  }, [subtotal, discountAmount]);

  const handleApplyCoupon = async (codeOverride?: string) => {
    const code = (codeOverride || couponCodeInput).trim().toUpperCase();
    if (!code) {
      toast.error('Please enter a coupon code.');
      return;
    }
    setValidatingCoupon(true);
    const snapshot = cartSnapshot.current;
    try {
      const res = await api.post('/coupons/validate', {
        code,
        cartItems: cartItems.map(i => ({ productId: i.productId, quantity: i.quantity, variantId: i.variantId })),
      });
      if (snapshot !== cartSnapshot.current) return;
      if (res.data?.valid) {
        setAppliedCoupon({
          code: res.data.code,
          description: res.data.description,
          discountType: res.data.discountType,
          discountValue: res.data.discountValue,
          discountAmount: res.data.discountAmount,
        });
        setCouponCodeInput(res.data.code);
        setShowAvailableCoupons(false);
        toast.success(`Coupon "${res.data.code}" applied! Saved ₹${res.data.discountAmount.toLocaleString('en-IN')}`);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Invalid coupon code.');
    } finally {
      setValidatingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponCodeInput('');
    toast.success('Coupon removed');
  };

  if (!isOpen) return null;

  if (authLoading || loading) {
    return (
      <div className="fixed inset-0 z-[3000] bg-gray-100 md:bg-black/60 md:backdrop-blur-sm flex flex-col md:items-center md:justify-center p-0 md:p-6 animate-in fade-in duration-200">
        <div className="bg-gray-100 md:bg-page w-full h-full md:h-auto md:max-h-[90vh] md:w-full md:max-w-5xl md:rounded-2xl md:shadow-2xl flex flex-col relative overflow-hidden">
          {/* Header */}
          <div className="md:bg-white border-b border-gray-100 px-4 py-2 pt-[max(8px,env(safe-area-inset-top))] flex justify-between items-center shrink-0 rounded-t-2xl">
            <h2 className="text-xl font-bold text-gray-900 hidden md:block">Secure Checkout</h2>
            <div className="md:hidden h-6 w-32 bg-gray-200 rounded animate-pulse" />
            <button onClick={onClose} className="text-gray-400 bg-transparent border-none cursor-pointer">
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-0 md:p-6">
            <div className="flex flex-col lg:flex-row gap-2 md:gap-8 items-start">
              <div className="flex-1 w-full flex flex-col gap-2.5 md:gap-6">
                {/* Address block skeleton */}
                <div className="bg-white px-5 py-4 border border-gray-100 rounded-2xl shadow-[var(--shadow-soft)] mx-2 md:mx-0 mt-2 md:mt-0">
                  <div className="flex items-center gap-4">
                    <div className="w-6 h-6 rounded-full bg-gray-200 animate-pulse shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 bg-gray-200 rounded animate-pulse w-2/3" />
                      <div className="h-3 bg-gray-100 rounded animate-pulse w-full" />
                    </div>
                  </div>
                </div>

                {/* Order summary skeleton (mobile) */}
                <div className="bg-white px-5 py-5 border border-gray-100 rounded-2xl shadow-[var(--shadow-soft)] md:hidden mx-2 mt-2 space-y-3">
                  <div className="h-4 bg-gray-200 rounded animate-pulse w-1/3 mb-2" />
                  {[0, 1].map(i => (
                    <div key={i} className="flex justify-between">
                      <div className="h-3 bg-gray-100 rounded animate-pulse w-1/4" />
                      <div className="h-3 bg-gray-100 rounded animate-pulse w-1/5" />
                    </div>
                  ))}
                </div>

                {/* Payment method skeleton (desktop) */}
                <div className="hidden md:block bg-white p-5 border border-gray-200 rounded-xl shadow-sm">
                  <div className="h-4 bg-gray-200 rounded animate-pulse w-1/4 mb-4" />
                  <div className="h-16 bg-gray-100 rounded-xl animate-pulse" />
                </div>
              </div>

              {/* Sidebar skeleton (desktop) */}
              <div className="hidden md:block w-full lg:w-[350px] shrink-0">
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 space-y-4">
                  <div className="h-5 bg-gray-200 rounded animate-pulse w-2/3 pb-3 border-b border-gray-100" />
                  {[0, 1].map(i => (
                    <div key={i} className="flex justify-between">
                      <div className="h-3 bg-gray-100 rounded animate-pulse w-1/3" />
                      <div className="h-3 bg-gray-100 rounded animate-pulse w-1/4" />
                    </div>
                  ))}
                  <div className="h-12 bg-gray-200 rounded-xl animate-pulse mt-2" />
                </div>
              </div>
            </div>
          </div>

          {/* Sticky bottom button skeleton (mobile) */}
          <div className="md:hidden bg-white px-5 py-5 border-t border-gray-100 shrink-0">
            <div className="h-14 bg-gray-200 rounded-xl animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (!user) return null;

  if (!user.phone) {
    return (
      <div className="fixed inset-0 z-[3000] flex md:items-center md:justify-center">
        {/* Backdrop */}
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200" onClick={onClose} />
        
        {/* Modal / Bottom Sheet */}
        <div className="bg-white w-full md:w-auto md:min-w-[450px] md:max-w-xl absolute bottom-0 md:relative md:bottom-auto rounded-t-3xl md:rounded-2xl flex flex-col shadow-[0_-10px_40px_rgba(0,0,0,0.1)] md:shadow-2xl overflow-hidden animate-in slide-in-from-bottom md:slide-in-from-bottom-0 md:zoom-in-95 duration-300 pb-safe z-10">
          
          <div className="flex justify-end px-4 py-3 md:p-4 pb-0 bg-white relative">
             {/* Mobile Grabber */}
             <div className="md:hidden absolute left-1/2 -translate-x-1/2 top-3 w-12 h-1.5 bg-gray-200 rounded-full" />
             <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-900 hover:bg-gray-100 rounded-full transition-colors bg-transparent border-none cursor-pointer">
               <X className="w-5 h-5 md:w-5 md:h-5" />
             </button>
          </div>
          
          <div className="px-2 pb-6 md:px-0 md:pb-0">
            <PhoneVerification onVerified={() => fetchData()} />
          </div>
        </div>
      </div>
    );
  }



  return (
    <div className="fixed inset-0 z-[3000] bg-gray-100 md:bg-black/60 md:backdrop-blur-sm flex flex-col md:items-center md:justify-center p-0 md:p-6 animate-in fade-in duration-200">
      <div className="bg-gray-100 md:bg-page w-full h-full md:h-auto md:max-h-[90vh] md:w-full md:max-w-5xl md:rounded-2xl md:shadow-2xl flex flex-col relative overflow-hidden">
        
        {/* Header with Close Button */}
        <div className="md:bg-white border-b border-gray-100 px-4 py-2 pt-[max(8px,env(safe-area-inset-top))] flex justify-between items-center shrink-0 rounded-t-2xl md:rounded-t-2xl">
          <h2 className="text-lg md:text-xl font-bold text-gray-900 flex items-center gap-2">
            Secure Checkout
          </h2>
          <button onClick={onClose} aria-label="Close checkout" className="pressable w-11 h-11 grid place-items-center rounded-full text-gray-500 hover:bg-gray-200 bg-transparent border-none">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar relative md:p-6">
          <div className="flex flex-col lg:flex-row gap-2 md:gap-8 items-start">
            
            {/* Mobile-first Main Column */}
            <div className="flex-1 w-full flex flex-col gap-2.5 md:gap-6 md:bg-transparent">
              
              <form id="checkoutForm" onSubmit={handlePlaceOrder} className="hidden"></form>
              {checkoutLoadError && (
                <div role="alert" className="mx-2 md:mx-0 rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
                  <p>{checkoutLoadError}</p>
                  <div className="mt-2 flex gap-4 font-semibold">
                    <button type="button" onClick={() => void fetchData()}>Retry</button>
                    <button type="button" onClick={() => { onClose(); router.push('/'); }}>Continue shopping</button>
                  </div>
                </div>
              )}

              {/* Address Block */}
              <div className="bg-white px-5 py-4 border border-gray-100 rounded-2xl shadow-[var(--shadow-soft)] mx-2 md:mx-0">
                {shipping.address && shipping.fullName ? (
                  <div className="flex items-start gap-4">
                    <MapPin className="w-6 h-6 text-gold-ink mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-gray-900 text-[15px] truncate">
                        Delivering to {shipping.fullName}, {shipping.city}
                      </p>
                      <p className="text-sm text-gray-600 truncate mt-1">
                        {shipping.address}, {shipping.state} {shipping.pincode}
                      </p>
                    </div>
                    <button 
                      type="button" 
                      onClick={() => setShowAddressSelector(true)} 
                      className="text-gold-ink hover:text-ink font-bold text-sm bg-transparent border-none cursor-pointer pl-2"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                       <MapPin className="w-5 h-5 text-gray-400 shrink-0" />
                       <span className="font-bold text-gray-900">No Delivery Address</span>
                    </div>
                    <button type="button" onClick={() => setShowAddressSelector(true)} className="text-gold-ink font-semibold text-sm bg-transparent border-none cursor-pointer">
                      Add Address
                    </button>
                  </div>
                )}
              </div>

              {/* Continue Button & Trust Badge (Mobile) */}
              <div className="bg-white px-5 py-5 border border-gray-100 rounded-2xl shadow-[var(--shadow-soft)] md:hidden mx-2 mt-2">
                <button
                  type="submit"
                  form="checkoutForm"
                  disabled={placingOrder || !shipping.address || !!checkoutLoadError || validatingCoupon || !cartItems.length}
                  className="w-full py-4 bg-gold-primary hover:bg-gold-hover text-text-main font-bold rounded-xl shadow-md transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {placingOrder ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <span>{`Continue · Pay ₹${totalAmount.toLocaleString('en-IN')}`}</span>
                  )}
                </button>
                <div className="mt-5 flex items-center gap-3 text-sm text-emerald-800 bg-emerald-50/50 px-4 py-3 rounded-xl border border-emerald-100">
                  <div className="w-6 h-6 rounded-full bg-emerald-600 flex items-center justify-center text-white shrink-0">✓</div>
                  <span className="font-medium leading-tight">Secure Cashfree Payment Gateway. All UPI & Cards supported.</span>
                </div>
              </div>

              {/* Mobile Coupon Section */}
              <div className="bg-white px-5 py-4 border border-gray-100 rounded-2xl shadow-[var(--shadow-soft)] md:hidden mx-2 mt-2">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-gray-800 uppercase tracking-wider">
                    <Tag className="w-3.5 h-3.5 text-teal-600" />
                    <span>Coupon / Promo Code</span>
                  </div>
                  {availableCoupons.length > 0 && !appliedCoupon && (
                    <button
                      type="button"
                      onClick={() => setShowAvailableCoupons(true)}
                      className="text-xs font-bold text-teal-600 hover:text-teal-700 bg-transparent border-none cursor-pointer flex items-center gap-0.5"
                    >
                      <span>Offers ({availableCoupons.length})</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {appliedCoupon ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-4 h-4 stroke-[3]" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-emerald-900 text-xs tracking-wider">
                            {appliedCoupon.code}
                          </span>
                          <span className="text-[10px] bg-emerald-200 text-emerald-800 font-bold px-1.5 py-0.5 rounded">
                            APPLIED
                          </span>
                        </div>
                        <p className="text-xs text-emerald-700 font-semibold mt-0.5">
                          Saved ₹{discountAmount.toLocaleString('en-IN')}!
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-xs font-bold text-red-600 hover:text-red-700 px-2 py-1 bg-transparent border-none cursor-pointer shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Enter coupon code"
                        value={couponCodeInput}
                        onChange={e => setCouponCodeInput(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyCoupon();
                          }
                        }}
                        className="flex-1 px-3 py-2 text-xs font-mono font-bold uppercase bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:border-teal-500 focus:bg-white text-gray-900"
                      />
                      <button
                        type="button"
                        onClick={() => handleApplyCoupon()}
                        disabled={validatingCoupon || !couponCodeInput.trim()}
                        className="px-4 py-2 bg-teal-600 hover:bg-teal-700 disabled:bg-gray-200 text-white disabled:text-gray-400 font-bold text-xs rounded-lg transition-all cursor-pointer border-none flex items-center gap-1 shrink-0"
                      >
                        {validatingCoupon ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Apply'}
                      </button>
                    </div>

                    {availableCoupons.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowAvailableCoupons(true)}
                        className="mt-2.5 text-[11px] font-bold text-teal-600 hover:underline bg-transparent border-none cursor-pointer flex items-center gap-1"
                      >
                        <Sparkles className="w-3 h-3 text-amber-500" />
                        <span>View {availableCoupons.length} available offers</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Mobile Order Summary */}
              <div className="bg-white px-5 py-5 border border-gray-100 rounded-2xl shadow-[var(--shadow-soft)] md:hidden mx-2 mt-2">
                 <h3 className="font-bold text-gray-900 mb-3">Order Summary</h3>
                 <div className="space-y-2 text-sm text-gray-600">
                   <div className="flex justify-between">
                     <span>Items ({cartItems.length}):</span>
                     <span className="font-medium text-gray-800">₹{subtotal.toLocaleString('en-IN')}</span>
                   </div>
                   {discountAmount > 0 && (
                     <div className="flex justify-between text-emerald-600 font-semibold">
                       <span>Coupon Discount ({appliedCoupon?.code}):</span>
                       <span>-₹{discountAmount.toLocaleString('en-IN')}</span>
                     </div>
                   )}
                   <div className="flex justify-between">
                     <span>Delivery:</span>
                     <span className="text-emerald-600 font-medium">FREE</span>
                   </div>
                   <div className="flex justify-between pt-3 border-t border-gray-100 font-bold text-gray-900 text-base mt-3">
                     <span>Order Total:</span>
                     <span className="text-red-700">₹{totalAmount.toLocaleString('en-IN')}</span>
                   </div>
                 </div>
              </div>
              
              {/* Desktop Only Payment Methods section */}
              <div className="hidden md:block bg-white p-5 border border-gray-200 rounded-xl shadow-sm">
                 <h2 className="text-lg font-bold text-gray-900 mb-4">Payment Method</h2>
                 <div className="flex items-start gap-4 p-4 border-2 border-indigo-500 bg-indigo-50/40 rounded-xl shadow-sm">
                   <div className="flex-1">
                      <p className="font-bold text-gray-900 flex items-center gap-2">
                        Pay Online <span className="bg-indigo-100 text-indigo-700 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase">Recommended</span>
                      </p>
                      <p className="text-sm text-gray-500 mt-1">UPI, Credit/Debit Cards, Net Banking, and Wallets</p>
                   </div>
                 </div>
              </div>

            </div>

             {/* Desktop Sidebar Order Summary */}
             <div className="hidden md:block w-full lg:w-[350px] shrink-0">
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 sticky top-6 space-y-5">
                  <h2 className="text-xl font-bold text-gray-900 pb-3 border-b border-gray-100">Order Summary</h2>

                  {/* Desktop Coupon Input */}
                  <div className="bg-gray-50/70 p-3.5 rounded-xl border border-gray-200">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-gray-800 uppercase tracking-wider">
                        <Tag className="w-3.5 h-3.5 text-teal-600" />
                        <span>Coupons & Offers</span>
                      </div>
                      {availableCoupons.length > 0 && !appliedCoupon && (
                        <button
                          type="button"
                          onClick={() => setShowAvailableCoupons(true)}
                          className="text-[11px] font-bold text-teal-600 hover:text-teal-700 bg-transparent border-none cursor-pointer flex items-center gap-0.5"
                        >
                          <span>Offers ({availableCoupons.length})</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {appliedCoupon ? (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 flex items-center justify-between">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-emerald-900 text-xs tracking-wider">
                              {appliedCoupon.code}
                            </span>
                            <span className="text-[10px] bg-emerald-200 text-emerald-800 font-bold px-1.5 py-0.2 rounded">
                              APPLIED
                            </span>
                          </div>
                          <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                            Saved ₹{discountAmount.toLocaleString('en-IN')}!
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleRemoveCoupon}
                          className="text-xs font-bold text-red-600 hover:text-red-700 px-1.5 py-0.5 bg-transparent border-none cursor-pointer shrink-0"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Enter promo code"
                            value={couponCodeInput}
                            onChange={e => setCouponCodeInput(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleApplyCoupon();
                              }
                            }}
                            className="flex-1 px-3 py-2 text-xs font-mono font-bold uppercase bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-teal-500 text-gray-900"
                          />
                          <button
                            type="button"
                            onClick={() => handleApplyCoupon()}
                            disabled={validatingCoupon || !couponCodeInput.trim()}
                            className="px-3.5 py-2 bg-teal-600 hover:bg-teal-700 disabled:bg-gray-200 text-white disabled:text-gray-400 font-bold text-xs rounded-lg transition-all cursor-pointer border-none flex items-center gap-1 shrink-0"
                          >
                            {validatingCoupon ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Apply'}
                          </button>
                        </div>
                        {availableCoupons.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowAvailableCoupons(true)}
                            className="mt-2 text-[11px] font-bold text-teal-600 hover:underline bg-transparent border-none cursor-pointer flex items-center gap-1"
                          >
                            <Sparkles className="w-3 h-3 text-amber-500" />
                            <span>View {availableCoupons.length} available offers</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="border-b border-gray-100 pb-4 space-y-3 text-sm text-gray-600">
                    <div className="flex justify-between">
                      <span>Items ({cartItems.length}):</span>
                      <span className="font-semibold text-gray-800">₹{subtotal.toLocaleString('en-IN')}</span>
                    </div>
                    {discountAmount > 0 && (
                      <div className="flex justify-between text-emerald-600 font-semibold">
                        <span>Coupon Discount ({appliedCoupon?.code}):</span>
                        <span>-₹{discountAmount.toLocaleString('en-IN')}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>Delivery:</span>
                      <span className="text-emerald-600 font-semibold">FREE</span>
                    </div>
                  </div>
                  <div className="flex justify-between items-end text-xl font-semibold text-gray-900">
                    <span>Order Total:</span>
                    <span className="text-2xl text-red-700">₹{totalAmount.toLocaleString('en-IN')}</span>
                  </div>
                 <button
                   type="submit"
                   form="checkoutForm"
                   disabled={placingOrder || !shipping.address || !!checkoutLoadError || validatingCoupon || !cartItems.length}
                   className="w-full py-4 bg-gold-primary hover:bg-gold-hover text-text-main font-bold rounded-xl transition-all shadow-md active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
                 >
                   {placingOrder ? (
                     <Loader2 className="w-5 h-5 animate-spin" />
                   ) : (
                     <span>{`Pay ₹${totalAmount.toLocaleString('en-IN')}`}</span>
                   )}
                 </button>
                 <p className="text-xs text-gray-500 text-center mt-3 flex items-center justify-center gap-1">
                   <Lock className="w-3 h-3" />
                   100% Secure Checkout
                 </p>
               </div>
            </div>
      </div>
      </div>

      {/* Address Selector Bottom Sheet / Overlay */}
      {showAddressSelector && (
        <div className="fixed inset-0 z-[4000] flex md:items-center md:justify-center">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setShowAddressSelector(false)} />
          <div className="bg-white w-full md:w-[500px] absolute bottom-0 md:relative rounded-t-3xl md:rounded-2xl flex flex-col shadow-2xl max-h-[90vh] animate-in slide-in-from-bottom md:zoom-in-95 duration-300 pb-safe z-10">
            <div className="flex justify-between items-center p-5 border-b border-gray-100 relative bg-white rounded-t-3xl md:rounded-t-2xl z-20">
              <div className="md:hidden absolute left-1/2 -translate-x-1/2 top-2.5 w-12 h-1.5 bg-gray-200 rounded-full" />
              <h2 className="text-xl font-bold text-gray-900 mt-2 md:mt-0">Select Address</h2>
              <button onClick={() => setShowAddressSelector(false)} className="p-2 text-gray-400 hover:text-gray-900 bg-gray-50 hover:bg-gray-100 rounded-full transition-colors cursor-pointer border-none mt-2 md:mt-0">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="overflow-y-auto p-5 custom-scrollbar bg-gray-50 flex-1">
              {addresses.length > 0 && !useNewAddress ? (
                <div className="flex flex-col gap-3">
                  {addresses.map(addr => {
                    const isSelected = shipping.id === addr.id || (shipping.address === addr.address && shipping.pincode === addr.pincode);
                    return (
                      <label
                        key={addr.id}
                        className={`flex gap-3.75 p-4 border rounded-xl cursor-pointer transition-all ${
                          isSelected
                            ? 'border-gold-primary bg-gold-light/20 shadow-sm ring-1 ring-gold-primary/20'
                            : 'border-gray-200 bg-white hover:bg-gray-50/50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="addressSelectionOverlay"
                          checked={isSelected}
                          onChange={() => {
                             setShipping({...shipping, ...addr});
                             setShowAddressSelector(false);
                          }}
                          className="mt-1 cursor-pointer"
                        />
                        <div className="text-gray-700 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <strong className="text-gray-900 font-bold">{addr.fullName}</strong>
                            {addr.isDefault && (
                              <span className="text-[10px] font-bold uppercase tracking-wider text-gold-ink bg-gold-light px-2 py-0.5 rounded-full">Default</span>
                            )}
                          </div>
                          <div className="text-sm mt-1 text-gray-600 leading-relaxed">{addr.address}, {addr.city}, {addr.state} {addr.pincode}</div>
                          <div className="text-sm mt-2 text-gray-500 font-medium">Phone: {addr.phone}</div>
                        </div>
                      </label>
                    );
                  })}
                  
                  <button
                    type="button"
                    onClick={() => {
                      setShipping(prev => ({
                        fullName: prev.fullName || '',
                        email: prev.email || '',
                        phone: prev.phone || '',
                        address: '',
                        city: '',
                        state: '',
                        pincode: '',
                      }));
                      setUseNewAddress(true);
                    }}
                    className="mt-4 flex items-center justify-center gap-2 w-full py-3.5 bg-white border-2 border-dashed border-gray-300 text-gold-ink hover:text-ink font-bold rounded-xl transition-all cursor-pointer shadow-sm"
                  >
                    <Plus className="w-5 h-5" /> Add New Address
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-5 bg-white p-5 rounded-xl border border-gray-100 shadow-sm">
                  {addresses.length > 0 && (
                     <button
                       type="button"
                       onClick={() => setUseNewAddress(false)}
                       className="text-sm text-gray-500 hover:text-gray-800 font-semibold flex items-center gap-1 cursor-pointer bg-transparent border-none self-start"
                     >
                       ← Back to Saved Addresses
                     </button>
                  )}
                  
                  <button
                    type="button"
                    onClick={autoFillCheckoutLocation}
                    disabled={detectingLoc}
                    className="flex items-center justify-center gap-2 w-full py-3 bg-blue-50 hover:bg-blue-100 active:bg-blue-200 border border-blue-200 text-blue-700 font-bold rounded-xl text-sm transition-all cursor-pointer disabled:opacity-50"
                  >
                    <MapPin className="w-4 h-4" />
                    {detectingLoc ? 'Detecting...' : 'Use Current Location'}
                  </button>
                  
                  <div className="flex flex-col gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wide">Full Name</label>
                      <input type="text" value={shipping.fullName} onChange={e => setShipping({...shipping, fullName: e.target.value})} className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none transition-all focus:border-gold-primary focus:ring-2 focus:ring-gold-primary/20 focus:bg-white" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wide">Phone Number</label>
                      <input type="tel" value={shipping.phone} onChange={e => setShipping({...shipping, phone: e.target.value})} className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none transition-all focus:border-gold-primary focus:ring-2 focus:ring-gold-primary/20 focus:bg-white" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wide">Complete Address</label>
                      <textarea rows={3} value={shipping.address} onChange={e => setShipping({...shipping, address: e.target.value})} className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none transition-all focus:border-gold-primary focus:ring-2 focus:ring-gold-primary/20 focus:bg-white"></textarea>
                    </div>
                    <div className="flex gap-4">
                      <div className="flex-1">
                        <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wide">Pincode</label>
                        <input type="text" maxLength={6} value={shipping.pincode} onChange={e => setShipping({...shipping, pincode: e.target.value.replace(/\D/g, '')})} className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none transition-all focus:border-gold-primary focus:ring-2 focus:ring-gold-primary/20 focus:bg-white" />
                      </div>
                      <div className="flex-1">
                        <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wide">City</label>
                        <input type="text" value={shipping.city} onChange={e => setShipping({...shipping, city: e.target.value})} className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none transition-all focus:border-gold-primary focus:ring-2 focus:ring-gold-primary/20 focus:bg-white" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wide">State</label>
                      <input type="text" readOnly={pincodeLoading} value={shipping.state} onChange={e => setShipping({...shipping, state: e.target.value})} className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm outline-none transition-all focus:border-gold-primary focus:ring-2 focus:ring-gold-primary/20 disabled:bg-gray-100 disabled:text-gray-500" />
                    </div>
                  </div>
                </div>
              )}
            </div>
            
            {useNewAddress && (
              <div className="p-5 border-t border-gray-100 bg-white">
                <button
                  type="button"
                  onClick={() => setShowAddressSelector(false)}
                  disabled={!shipping.address || !shipping.pincode}
                  className="w-full py-3.5 bg-gold-primary hover:bg-gold-hover text-text-main font-bold rounded-xl transition-all shadow-md active:scale-[0.98] cursor-pointer disabled:opacity-50"
                >
                  Save & Continue
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {/* Available Coupons Bottom Sheet / Modal */}
      {showAvailableCoupons && (
        <div className="fixed inset-0 z-[4500] flex md:items-center md:justify-center">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setShowAvailableCoupons(false)} />
          <div className="bg-white w-full md:w-[480px] absolute bottom-0 md:relative rounded-t-3xl md:rounded-2xl flex flex-col shadow-2xl max-h-[85vh] animate-in slide-in-from-bottom md:zoom-in-95 duration-300 pb-safe z-10 overflow-hidden">
            <div className="flex justify-between items-center p-5 border-b border-gray-100 bg-white">
              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-teal-600" />
                <h3 className="text-lg font-bold text-gray-900">Available Coupons</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAvailableCoupons(false)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg border-none bg-transparent cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 bg-gray-50/50 flex-1">
              {availableCoupons.length === 0 ? (
                <div className="text-center py-8 text-gray-500 text-sm">
                  No active coupons available at the moment.
                </div>
              ) : (
                availableCoupons.map((c: any) => {
                  const meetsMinOrder = subtotal >= (c.minOrderValue || 0);
                  const isCurrent = appliedCoupon?.code === c.code;

                  return (
                    <div
                      key={c.id || c.code}
                      className={`p-4 rounded-xl border bg-white transition-all ${
                        isCurrent
                          ? 'border-emerald-500 ring-1 ring-emerald-500/30'
                          : meetsMinOrder
                          ? 'border-gray-200 hover:border-teal-500'
                          : 'border-gray-200 opacity-60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-gray-900 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded text-xs tracking-wider">
                              {c.code}
                            </span>
                            <span className="text-xs font-bold text-teal-600">
                              {c.discountType === 'PERCENTAGE'
                                ? `${c.discountValue}% OFF`
                                : `₹${c.discountValue} FLAT OFF`}
                            </span>
                          </div>
                          {c.description && (
                            <p className="text-xs text-gray-600 mt-1.5 leading-relaxed font-medium">
                              {c.description}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] text-gray-400">
                            {c.minOrderValue > 0 && (
                              <span>Min order: ₹{c.minOrderValue.toLocaleString('en-IN')}</span>
                            )}
                            {c.maxDiscountAmount && (
                              <span>• Max discount: ₹{c.maxDiscountAmount.toLocaleString('en-IN')}</span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!meetsMinOrder || isCurrent || validatingCoupon}
                          onClick={() => handleApplyCoupon(c.code)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border-none cursor-pointer shrink-0 ${
                            isCurrent
                              ? 'bg-emerald-100 text-emerald-800 cursor-default'
                              : meetsMinOrder
                              ? 'bg-teal-600 hover:bg-teal-700 text-white shadow-sm'
                              : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                          }`}
                        >
                          {isCurrent ? 'Applied' : 'Apply'}
                        </button>
                      </div>

                      {!meetsMinOrder && (
                        <p className="text-[11px] text-amber-600 font-medium mt-2 bg-amber-50 p-1.5 rounded-md">
                          Add ₹{((c.minOrderValue || 0) - subtotal).toLocaleString('en-IN')} more to unlock this coupon.
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}
