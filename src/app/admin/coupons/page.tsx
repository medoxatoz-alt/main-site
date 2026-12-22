'use client';

import { Suspense, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2, LayoutDashboard, Tag } from 'lucide-react';
import CouponsTab from '@/sections/admin/CouponsTab';

function AdminCouponsContent() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && (!user || user.role !== 'admin')) {
      router.replace('/signin');
    }
  }, [user, loading, router]);

  if (loading || !user || user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-page flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-amber-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-page text-ink flex flex-col">
      {/* Top Bar */}
      <header className="h-16 border-b border-line px-6 flex items-center justify-between bg-white/95 backdrop-blur-md sticky top-0 z-30">
        <div className="flex items-center gap-4">
          <Link
            href="/admin?tab=coupons"
            className="flex items-center gap-2 text-xs font-semibold text-gray-600 hover:text-ink bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg transition-colors text-decoration-none"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Admin Dashboard
          </Link>
          <div className="h-4 w-px bg-line" />
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Tag className="w-4 h-4 text-teal-600" />
            <span>Coupon & Promo Codes</span>
          </div>
        </div>

        <Link
          href="/admin"
          className="flex items-center gap-2 text-xs font-semibold text-ink hover:bg-gray-100 border border-line px-3 py-1.5 rounded-lg transition-colors text-decoration-none"
        >
          <LayoutDashboard className="w-3.5 h-3.5 text-amber-600" /> Full Panel
        </Link>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        <CouponsTab />
      </main>
    </div>
  );
}

export default function AdminCouponsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-page flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-amber-500 animate-spin" />
        </div>
      }
    >
      <AdminCouponsContent />
    </Suspense>
  );
}
