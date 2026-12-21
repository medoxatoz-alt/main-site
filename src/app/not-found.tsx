import Link from 'next/link';
import Navbar from '@/components/Navbar';
import { PackageSearch } from 'lucide-react';

export default function NotFound() {
  return (
    <main className="min-h-screen bg-page flex flex-col">
      <Navbar />
      <div className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="bg-white border border-line rounded-2xl p-8 max-w-md w-full text-center shadow-[var(--shadow-soft)]">
          <div className="w-12 h-12 rounded-full bg-gray-100 text-gray-500 grid place-items-center mx-auto mb-4">
            <PackageSearch className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-semibold text-ink">Page not found</h1>
          <p className="text-sm text-text-muted mt-1.5">
            The page you&apos;re looking for doesn&apos;t exist or may have moved.
          </p>
          <Link
            href="/"
            className="pressable mt-6 h-11 px-6 rounded-xl bg-ink text-white text-sm font-semibold inline-flex items-center justify-center"
          >
            Back to homepage
          </Link>
        </div>
      </div>
    </main>
  );
}
