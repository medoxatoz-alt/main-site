'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled page error:', error?.message || error);
  }, [error]);

  return (
    <main className="min-h-screen bg-page flex flex-col">
      <Navbar />
      <div className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="bg-white border border-line rounded-2xl p-8 max-w-md w-full text-center shadow-[var(--shadow-soft)]">
          <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 grid place-items-center mx-auto mb-4">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-semibold text-ink">Something went wrong</h1>
          <p className="text-sm text-text-muted mt-1.5">
            We hit an unexpected issue loading this page. Try refreshing the view or returning home.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-2.5 justify-center">
            <button
              type="button"
              onClick={reset}
              className="pressable h-11 px-5 rounded-xl bg-ink text-white text-sm font-semibold inline-flex items-center justify-center gap-2 border-none cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" /> Try again
            </button>
            <Link
              href="/"
              className="pressable h-11 px-5 rounded-xl border border-line bg-white text-ink text-sm font-medium inline-flex items-center justify-center gap-2"
            >
              <Home className="w-4 h-4" /> Go home
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
