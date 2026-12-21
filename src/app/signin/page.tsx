'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useAuth } from '@/context/AuthContext';
import api, { saveToken } from '@/lib/api';
import toast from 'react-hot-toast';
import Link from 'next/link';
import { Eye, EyeOff, Loader2 } from 'lucide-react';

// Firebase Client SDK
import { auth } from '@/firebase';
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
  signInWithEmailAndPassword,
  sendEmailVerification,
  signOut,
} from 'firebase/auth';

function SignInContent() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [loginMethod, setLoginMethod] = useState<'initial' | 'email' | 'phone'>('initial');
  const [otpStep, setOtpStep] = useState(false);
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);

  const { refreshUser } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedRedirect = searchParams.get('redirect');
  // Restrict return destinations to local paths.
  const destination = requestedRedirect && /^\/(?![\/\\])/.test(requestedRedirect) && !/[\\\u0000-\u001f]/.test(requestedRedirect)
    ? requestedRedirect : '/';

  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const recaptchaWidgetIdRef = useRef<number | null>(null);

  // Pre-render invisible reCAPTCHA once on mount per Firebase docs
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      auth.settings.appVerificationDisabledForTesting = true;
    }

    let isMounted = true;
    try {
      const verifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
        size: 'invisible',
        callback: () => {},
      });
      verifier
        .render()
        .then((widgetId: number) => {
          if (isMounted) {
            recaptchaWidgetIdRef.current = widgetId;
            recaptchaVerifierRef.current = verifier;
          }
        })
        .catch((err) => {
          // Prevent unhandled promise rejection if cancelled, blocked, or network times out
          console.warn('reCAPTCHA render notice:', err?.message || err);
        });

      return () => {
        isMounted = false;
        try {
          verifier.clear();
        } catch {
          // ignore clear errors on unmount
        }
        recaptchaVerifierRef.current = null;
        recaptchaWidgetIdRef.current = null;
      };
    } catch (e) {
      console.warn('Failed to initialize RecaptchaVerifier:', e);
    }
  }, []);

  const completeLoginWithBackend = async (idToken: string, name?: string) => {
    try {
      const res = await api.post('/auth/verify', { idToken, name, isSignup: false });
      if (res.data.token) saveToken(res.data.token);
      await refreshUser();
      await signOut(auth); // Clear local firebase state, rely on HTTP cookie
      toast.success('Logged in successfully!');
      router.replace(destination);
    } catch (err: any) {
      if (err.response?.status === 404 && err.response?.data?.code === 'USER_NOT_FOUND') {
        toast.error('Account not found. Redirecting to Sign Up...');
        setTimeout(() => {
          router.push('/signup');
        }, 1500);
      } else {
        toast.error(err.response?.data?.error || 'Authentication failed on server.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setNeedsVerification(false);
    try {
      const res = await api.post('/auth/login', { email, password });
      if (res.data.token) saveToken(res.data.token);
      await refreshUser();
      toast.success('Logged in successfully!');
      router.replace(destination);
    } catch (err: any) {
      const code = err.response?.data?.code;
      if (err.response?.status === 404 && code === 'USER_NOT_FOUND') {
        toast.error('Account not found. Redirecting to Sign Up...');
        setTimeout(() => {
          router.push('/signup');
        }, 1500);
      } else if (code === 'EMAIL_NOT_VERIFIED') {
        toast.error('Please verify your email before signing in.');
        setNeedsVerification(true);
      } else {
        toast.error(err.response?.data?.error || 'Login failed. Please check your credentials.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      await sendEmailVerification(cred.user);
      await signOut(auth);
      toast.success('Verification email sent again.');
    } catch {
      toast.error('Could not resend right now. Check your credentials and try again.');
    } finally {
      setLoading(false);
    }
  };

  const requestOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phoneNumber.length !== 10) {
      toast.error('Please enter a valid 10-digit phone number.');
      return;
    }
    setLoading(true);
    try {
      if (!recaptchaVerifierRef.current) {
        const verifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
          callback: () => {},
        });
        const widgetId = await verifier.render();
        recaptchaWidgetIdRef.current = widgetId;
        recaptchaVerifierRef.current = verifier;
      }
      const formattedPhone = phoneNumber.startsWith('+') ? phoneNumber : `+91${phoneNumber}`;
      const confirmation = await signInWithPhoneNumber(auth, formattedPhone, recaptchaVerifierRef.current);
      setConfirmationResult(confirmation);
      setOtpStep(true);
      toast.success('OTP sent to your phone.');
    } catch (err: any) {
      console.error(err);
      if (recaptchaWidgetIdRef.current !== null && (window as any).grecaptcha?.reset) {
        try {
          (window as any).grecaptcha.reset(recaptchaWidgetIdRef.current);
        } catch {}
      } else {
        recaptchaVerifierRef.current?.render().then((widgetId: number) => {
          (window as any).grecaptcha?.reset(widgetId);
          recaptchaWidgetIdRef.current = widgetId;
        }).catch(() => {});
      }
      toast.error(err.message || 'Failed to send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const verifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult) return;
    setLoading(true);
    try {
      const result = await confirmationResult.confirm(otp);
      const idToken = await result.user.getIdToken();
      await completeLoginWithBackend(idToken);
    } catch (err: any) {
      console.error(err);
      toast.error('Invalid OTP.');
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-white sm:bg-page overflow-y-auto">
      {/* Left side: Hero Banner on desktop */}
      <div className="hidden lg:flex flex-1 bg-nav-bg text-white flex-col justify-center px-16 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-full opacity-10 pointer-events-none">
          <div className="absolute top-[-10%] right-[-5%] w-[300px] h-[300px] rounded-full bg-gold-primary blur-3xl"></div>
          <div className="absolute bottom-[-10%] left-[-10%] w-[400px] h-[400px] rounded-full bg-ink blur-3xl"></div>
        </div>

        <div className="relative z-10 max-w-xl">
          <img src="/logo.webp" alt="MedoxAtoZ Logo" className="h-24 w-auto object-contain mb-8 filter" />
          <h1 className="text-4xl md:text-5xl font-semibold mb-6 leading-tight">
            Your Trusted Health Partner
          </h1>
          <p className="text-lg md:text-xl text-gray-300 mb-8 leading-relaxed">
            Access thousands of medical products, manage your orders, and enjoy seamless healthcare delivery right to your doorstep.
          </p>
          <div className="flex items-center gap-4 text-sm font-semibold text-gold-primary">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">✓</span>
              Fast Delivery
            </div>
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">✓</span>
              Genuine Products
            </div>
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">✓</span>
              Secure Payments
            </div>
          </div>
        </div>
      </div>

      {/* Right side: Sign In Form */}
      <div className="flex-1 flex flex-col justify-center items-center py-6 px-4 mt-4 sm:py-12 sm:px-6 lg:px-8 relative">
        <a
          href="/"
          className="absolute top-4 right-4 sm:top-8 sm:right-8 text-sm font-semibold text-gray-500 hover:text-ink transition-colors flex items-center gap-1.5"
        >
          Sign in Later
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="5" y1="12" x2="19" y2="12"></line>
            <polyline points="12 5 19 12 12 19"></polyline>
          </svg>
        </a>

        <div className="w-full flex flex-col px-2 pt-0 pb-6 sm:max-w-[440px] mt-8 sm:mt-0">
          <div className="text-center mb-5 sm:mb-8 flex flex-col items-center">
            <a href="/" className="cursor-pointer inline-block mb-3 lg:hidden">
              <span className="inline-flex items-center justify-center rounded-2xl bg-nav-bg px-4 py-2.5 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.35)]"><img src="/logo.webp" alt="MedoxAtoZ Logo" className="h-11 w-auto object-contain" /></span>
            </a>
            <h2 className="text-2xl sm:text-3xl font-semibold text-gray-900 tracking-tight">Welcome back</h2>
            <p className="text-sm text-gray-500 mt-1 sm:mt-2 font-medium">Sign in to your account to continue</p>
          </div>

          {/* Hidden recaptcha container for phone auth */}
          <div id="recaptcha-container"></div>

          {!otpStep ? (
            <>
              {loginMethod === 'initial' && (
                <div className="flex flex-col gap-3 w-full animate-in fade-in duration-200">
                  {/* Option 1: Continue with Phone */}
                  <button
                    type="button"
                    onClick={() => setLoginMethod('phone')}
                    className="w-full py-3 sm:py-3.5 bg-white text-gray-800 border border-gray-300 font-semibold rounded-full transition-all flex items-center justify-center gap-3 shadow-sm hover:bg-gray-50 hover:border-gray-400 active:scale-[0.98] cursor-pointer"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
                    </svg>
                    <span className="text-[15px]">Continue with phone</span>
                  </button>

                  {/* Option 3: Continue with Email */}
                  <button
                    type="button"
                    onClick={() => setLoginMethod('email')}
                    className="w-full py-3 sm:py-3.5 bg-white text-gray-800 border border-gray-300 font-semibold rounded-full transition-all flex items-center justify-center gap-3 shadow-sm hover:bg-gray-50 hover:border-gray-400 active:scale-[0.98] cursor-pointer"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
                      <polyline points="22,6 12,13 2,6"></polyline>
                    </svg>
                    <span className="text-[15px]">Continue with email</span>
                  </button>
                </div>
              )}

              {loginMethod === 'email' && (
                <form onSubmit={handleEmailLogin} className="flex flex-col gap-4 w-full animate-in fade-in duration-200">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    required
                    className="w-full px-4 py-3.5 border border-gray-300 rounded-[32px] text-[15px] outline-none transition-all focus:border-black focus:ring-1 focus:ring-black"
                  />

                  {/* Password with Visibility Toggle Icon */}
                  <div className="relative w-full">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password"
                      required
                      className="w-full pl-4 pr-12 py-3.5 border border-gray-300 rounded-[32px] text-[15px] outline-none transition-all focus:border-black focus:ring-1 focus:ring-black"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-gray-700 transition-colors cursor-pointer bg-transparent border-none rounded-full"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>

                  <div className="flex justify-end px-2">
                    <Link href="/forgot-password" className="text-sm font-semibold text-gray-600 hover:text-black">
                      Forgot Password?
                    </Link>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 bg-nav-bg hover:bg-black text-white font-bold rounded-full transition-all mt-1 active:scale-[0.98] disabled:opacity-50 text-[15px] cursor-pointer flex items-center justify-center gap-2"
                  >
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{loading ? 'Signing in...' : 'Continue'}</span>
                  </button>

                  {needsVerification && (
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={loading}
                      className="text-sm font-semibold text-gold-ink hover:text-ink disabled:opacity-50 cursor-pointer"
                    >
                      Resend verification email
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setLoginMethod('initial')}
                    className="text-sm font-semibold text-gray-600 hover:text-black mt-1 cursor-pointer"
                  >
                    Back to options
                  </button>
                </form>
              )}

              {loginMethod === 'phone' && (
                <form onSubmit={requestOTP} className="flex flex-col gap-4 w-full animate-in fade-in duration-200">
                  <input
                    type="tel"
                    placeholder="Phone No (e.g. 9876543210)"
                    value={phoneNumber}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '');
                      if (val.length <= 10) setPhoneNumber(val);
                    }}
                    required
                    pattern="[0-9]{10}"
                    maxLength={10}
                    className="w-full px-4 py-3.5 border border-gray-300 rounded-[32px] text-[15px] outline-none transition-all focus:border-black focus:ring-1 focus:ring-black"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 bg-nav-bg hover:bg-black text-white font-bold rounded-full transition-all mt-1 active:scale-[0.98] disabled:opacity-50 text-[15px] cursor-pointer flex items-center justify-center gap-2"
                  >
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{loading ? 'Sending...' : 'Send OTP'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLoginMethod('initial')}
                    className="text-sm font-semibold text-gray-600 hover:text-black mt-1 cursor-pointer"
                  >
                    Back to options
                  </button>
                </form>
              )}
            </>
          ) : (
            <form onSubmit={verifyOTP} className="flex flex-col gap-5 w-full animate-in fade-in duration-200">
              <input
                type="text"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="6-digit code"
                required
                className="w-full px-4 py-3.5 border border-gray-300 rounded-[32px] text-[15px] outline-none transition-all focus:border-black focus:ring-1 focus:ring-black text-center tracking-[4px]"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 bg-nav-bg hover:bg-black text-white font-bold rounded-full transition-all active:scale-[0.98] disabled:opacity-50 text-[15px] cursor-pointer flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loading ? 'Verifying...' : 'Verify OTP & Login'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOtpStep(false);
                  setOtp('');
                }}
                className="text-sm font-semibold text-gray-600 hover:text-black cursor-pointer"
              >
                Back
              </button>
            </form>
          )}

          <div className="mt-4 sm:mt-5 text-sm text-center text-gray-500">
            New customer?{' '}
            <Link href="/signup" className="text-gold-ink hover:text-ink hover:underline font-bold">
              Start here.
            </Link>
          </div>

          <div className="mt-5 text-xs text-center text-gray-400 leading-normal">
            By continuing, you agree to MedoxAtoZ's{' '}
            <Link href="/terms" className="text-ink font-medium underline underline-offset-2 decoration-gray-300 hover:decoration-ink">
              Conditions of Use
            </Link>{' '}
            and{' '}
            <Link href="/privacy-policy" className="text-ink font-medium underline underline-offset-2 decoration-gray-300 hover:decoration-ink">
              Privacy Notice
            </Link>
            .
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SignIn() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <SignInContent />
    </Suspense>
  );
}
