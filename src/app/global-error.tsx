'use client';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f5f6f7] text-[#111315] flex items-center justify-center px-4 font-sans">
        <div className="bg-white border border-gray-200 rounded-2xl p-8 max-w-md w-full text-center shadow-sm">
          <h1 className="text-lg font-semibold">Application error</h1>
          <p className="text-sm text-gray-500 mt-2">
            An unexpected error occurred. Please try again or reload the page.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="mt-6 h-11 px-6 rounded-xl bg-[#111315] text-white text-sm font-semibold border-none cursor-pointer"
          >
            Reload view
          </button>
        </div>
      </body>
    </html>
  );
}
